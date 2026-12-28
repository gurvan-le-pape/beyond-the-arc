COMPOSE := docker compose -f docker/docker-compose.yml

.PHONY: up down logs ps psql check-web check-api check-engine e2e barrels refresh-static-data venv

# Start the local stack, rebuilt from this checkout, and wait until it answers
# The proxy reads its mounted files only when it starts, and Compose does not see them change.
up:
	$(COMPOSE) rm -sf proxy
	$(COMPOSE) up -d --build --wait
	@echo "The site: http://localhost:3000, the API: http://localhost:3000/api"

# Stop it. The database stays, in the volume beyond-the-arc_database
down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f $(ARGS)

ps:
	$(COMPOSE) ps

# Open the local database
psql:
	$(COMPOSE) exec database psql -U postgres beyond_the_arc

# The static checks of one app, as CI runs them
check-web: apps/web/node_modules/.package-lock.json
	cd apps/web && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build

check-api: apps/api/node_modules/.package-lock.json
	cd apps/api && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build

# npm writes this file at the end of an install: an app is installed again when its
# lockfile changes.
apps/%/node_modules/.package-lock.json: apps/%/package-lock.json
	cd apps/$* && npm ci --no-audit --no-fund
	@touch $@

# In the Python of the engine's image, which this machine may not have. The virtualenv
# (apps/engine/venv) is made there too, and only works there.
ENGINE_PYTHON := docker run --rm --init --cpus 2 --user $(shell id -u):$(shell id -g) -e HOME=/tmp -e PYTHONPATH=src \
	-v "$(CURDIR)/apps/engine:/engine" -w /engine $(shell sed -n 's/^FROM //p' docker/engine/Dockerfile)
check-engine: apps/engine/venv/.stamp
	$(ENGINE_PYTHON) sh -c '. venv/bin/activate && ruff check --no-cache --output-format concise . && \
	  lint-imports --no-cache && python -m pytest -p no:cacheprovider'

apps/engine/venv/.stamp: apps/engine/requirements.txt apps/engine/requirements-dev.txt docker/engine/Dockerfile
	$(ENGINE_PYTHON) sh -c 'python -m venv --clear venv && venv/bin/pip install -q -r requirements-dev.txt'
	@touch $@

# Run the end-to-end journeys (e2e/v1) against the local stack, or the site E2E_BASE_URL
# names, in the Playwright image boot-check.sh pins: this machine's own browsers lack system
# libraries. Copied in, not mounted, so `npm ci` writes nothing root-owned here.
PLAYWRIGHT := $(shell sed -n 's/^playwright=//p' scripts/ci/boot-check.sh)
E2E_BASE_URL ?= http://localhost:3000
e2e:
	tar -C e2e --exclude node_modules --exclude test-results -c . | \
	  docker run --rm -i --network host --ipc host --cpus 4 -e E2E_BASE_URL=$(E2E_BASE_URL) $(PLAYWRIGHT) \
	  sh -c 'mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && npx playwright test -c playwright.v1.config.ts $(ARGS)'

# Generate the backend's barrel files (common/*/index.ts)
barrels:
	cd apps/backend && npm run barrels

# Refresh static reference data (leagues, committees, clubs, coordinates) from FFBB's
# public site and regenerate prisma/migrations/1_seed_static_data/migration.sql.
# Host-side (not Docker) - hits competitions.ffbb.com directly and takes
# ~1h20 (4480 pages at the 1s crawl-delay their robots.txt asks for).
# Review with `git diff` before committing. It rewrites a migration production has
# already applied: see docs/data-pipeline.md, "Static data", before landing it.
refresh-static-data: venv/.stamp
	@echo "This will take ~1h20 (scraping ~4480 pages from FFBB at 1 req/s)."
	venv/bin/python3 scripts/ffbb-import/scrape.py
	venv/bin/python3 scripts/ffbb-import/build_migration.py

# The virtualenv the two host-side scraper scripts run in, built from a pinned
# manifest. The stamp file is the target, so make reinstalls when the manifest
# changes: the directory exists as soon as it is created.
venv: venv/.stamp
venv/.stamp: scripts/ffbb-import/requirements.txt
	python3 -m venv venv
	venv/bin/pip install --disable-pip-version-check -q -r scripts/ffbb-import/requirements.txt
	@touch venv/.stamp
	@venv/bin/python3 --version
