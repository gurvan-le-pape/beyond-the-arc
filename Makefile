-include .env

COMPOSE := docker compose --env-file .env -f docker/docker-compose.yml
DEV := $(COMPOSE) -f docker/docker-compose.dev.yml
PSQL := $(COMPOSE) exec database psql -U $(DATABASE_USER) -d $(DATABASE_NAME)

.PHONY: build up-dev down clean logs-dev ps psql dev-frontend dev-backend barrels \
	refresh-static-data venv logs-scheduler reset-failed-matches season-progress match-progress e2e

# Build Docker images from scratch
build:
	$(COMPOSE) build --no-cache

# Start Docker containers in dev mode (with rebuild)
up-dev:
	$(DEV) up -d --build

# Run the end-to-end journeys (e2e/) against the stack on localhost:3000, in the
# Playwright image boot-check.sh pins: this machine's own browsers lack system
# libraries. Copied in, not mounted, so `npm ci` writes nothing root-owned here.
PLAYWRIGHT := $(shell sed -n 's/^playwright=//p' scripts/ci/boot-check.sh)
E2E_BASE_URL ?= http://localhost:3000
# A dev server compiles a route on its first request, which can outlast a test's
# 30 s when four workers hit new routes at once: each route is requested first.
E2E_ROUTES := en fr en/championships en/championships/1 en/teams/1 en/players/1 en/matches/1 \
  en/organizations/leagues en/organizations/leagues/1 en/organizations/committees/1 \
  en/organizations/clubs/1 en/search en/map
e2e:
	for route in $(E2E_ROUTES); do curl -s -o /dev/null --max-time 120 $(E2E_BASE_URL)/$$route; done
	tar -C e2e --exclude node_modules --exclude test-results -c . | \
	  docker run --rm -i --network host --ipc host -e E2E_BASE_URL=$(E2E_BASE_URL) $(PLAYWRIGHT) \
	  sh -c 'mkdir /e2e && cd /e2e && tar -x && npm ci --no-audit --no-fund --loglevel error && npx playwright test $(ARGS)'

# Stop Docker containers
down:
	$(COMPOSE) down

# Stop and remove volumes (wipes data)
clean:
	$(COMPOSE) down -v

# Follow the logs in dev mode
logs-dev:
	$(DEV) logs -f

ps:
	$(COMPOSE) ps

# Access PostgreSQL shell
psql:
	$(PSQL)

# Run frontend in dev mode
dev-frontend:
	$(COMPOSE) exec frontend npm run dev

# Run backend in dev mode
dev-backend:
	$(COMPOSE) exec backend npm run start:dev

# Generate the backend's barrel files (common/*/index.ts)
barrels:
	npm run barrels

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

# View scheduler logs
logs-scheduler:
	$(COMPOSE) logs -f scheduler

# Reset failed matches back to scheduled
reset-failed-matches:
	$(PSQL) \
		-c "UPDATE matches SET status = 'scheduled' WHERE status = 'failed';"

# Show season setup progress: leagues with teams in each season's championships
season-progress:
	$(PSQL) -c \
		"SELECT ch.season_year, COUNT(DISTINCT co.league_id) AS leagues_set_up FROM teams t JOIN pools p ON p.id = t.pool_id JOIN championships ch ON ch.id = p.championship_id JOIN clubs c ON c.id = t.club_id JOIN committees co ON co.id = c.committee_id GROUP BY ch.season_year ORDER BY ch.season_year;"

# Show match generation progress
match-progress:
	$(PSQL) -c \
		"SELECT status, COUNT(*) as count FROM matches GROUP BY status ORDER BY status;"
