COMPOSE := docker compose -f docker/docker-compose.yml
JOURNEYS_SEASON := $(shell sed -n 's/^journeys_season="\(.*\)"$$/\1/p' scripts/ci/boot-check.sh)

.PHONY: up down logs ps psql migration check-web check-api check-engine check-database check-season e2e

# Start the local stack, rebuilt from this checkout, and wait until it answers. Then write the
# season CI's journeys start from, which does nothing if the database holds it already.
# The proxy reads its mounted files only when it starts, and Compose does not see them change.
up:
	$(COMPOSE) rm -sf proxy
	$(COMPOSE) up -d --build --wait
	$(COMPOSE) exec -T -e DATABASE_URL=postgres://bta_engine@database:5432/beyond_the_arc engine \
	  python -m engine season $(JOURNEYS_SEASON)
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

# With NAME, a new migration to write by hand. Without, tries them all in a database of
# their own and reads apps/api/prisma/schema.prisma back from them (scripts/migration.sh)
migration: apps/api/node_modules/.package-lock.json
	scripts/migration.sh $(NAME)

# The static checks of one app, as CI runs them
check-web: apps/web/node_modules/.package-lock.json
	cd apps/web && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build

check-api: apps/api/node_modules/.package-lock.json
	cd apps/api && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build

# What the API's and the engine's checks need a PostgreSQL for: the local stack's, which
# must be up
check-database: ENGINE_OPTIONS := --network host
check-database: apps/api/node_modules/.package-lock.json apps/engine/venv/.stamp
	scripts/migration.sh --check
	cd apps/api && npm run test:database
	$(ENGINE_PYTHON) venv/bin/python -m pytest -p no:cacheprovider tests/db

# The figures of a first season already written, in the database SEASON_DATABASE_URL names,
# which is only read
check-season: ENGINE_OPTIONS := --network host -e SEASON_DATABASE_URL
check-season: apps/engine/venv/.stamp
	@test -n "$$SEASON_DATABASE_URL" || { echo "SEASON_DATABASE_URL names no database." >&2; exit 2; }
	$(ENGINE_PYTHON) venv/bin/python -m pytest -p no:cacheprovider $(addprefix tests/figures/test_,\
	  written_season.py first_season.py first_calendar.py every_championship.py)

# npm writes this file at the end of an install: an app is installed again when its
# lockfile changes.
apps/%/node_modules/.package-lock.json: apps/%/package-lock.json
	cd apps/$* && npm ci --no-audit --no-fund
	@touch $@

# In the Python of the engine's image, which this machine may not have. The virtualenv
# (apps/engine/venv) is made there too, and only works there.
ENGINE_PYTHON = docker run --rm --init --cpus 2 $(ENGINE_OPTIONS) --user $(shell id -u):$(shell id -g) -e HOME=/tmp -e PYTHONPATH=src \
	-v "$(CURDIR):/repo" -w /repo/apps/engine $(shell sed -n 's/^FROM //p' docker/engine/Dockerfile)
check-engine: apps/engine/venv/.stamp
	$(ENGINE_PYTHON) sh -c '. venv/bin/activate && ruff check --no-cache --output-format concise . && \
	  lint-imports --no-cache && python -m pytest -p no:cacheprovider --ignore tests/db'

apps/engine/venv/.stamp: apps/engine/requirements.txt apps/engine/requirements-dev.txt docker/engine/Dockerfile Makefile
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
	  sh -c 'mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && npx playwright test $(ARGS)'
