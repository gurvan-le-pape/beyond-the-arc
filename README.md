# Beyond The Arc

> `main` is being rebuilt as V1, the next version of the site: what follows describes the version it replaces.
> The site people visit is on the branch [`v0`](https://github.com/gurvan-le-pape/beyond-the-arc/tree/v0).

A basketball data platform modelling the French competition structure: leagues, committees, clubs, teams, players and matches. Live at [beyondthearc.app](https://beyondthearc.app).

The competition structure is real: clubs, leagues and committees scraped from the French federation's public site and geocoded. The matches and stats are simulated: a Python scheduler plays each match when its start time passes, possession by possession.

## Stack

| Part      | Technology                                                                            | Code                         |
| --------- | ------------------------------------------------------------------------------------- | ---------------------------- |
| Frontend  | Next.js 16 (App Router), TanStack Query, MapLibre                                     | `apps/frontend`              |
| Backend   | NestJS 11, read-only public REST API                                                  | `apps/backend`               |
| Database  | PostgreSQL through Prisma 7                                                           | `apps/backend/prisma`        |
| Scheduler | Python, generates match results, stats and shot charts                                | `apps/scheduler`             |
| Ops       | k3s, Argo CD, Terraform, Ansible, Docker Compose, GitHub Actions, Prometheus, Grafana | `infra`, `docker`, `.github` |

## Run it locally

You need Docker with Compose and `make`.

1. Create the environment file:

   ```bash
   cp .env.example .env
   ```

   In `.env`, set the database name, user and password to any values, and point the frontend at your machine:

   ```bash
   FRONTEND_URL=http://localhost:3000
   NEXT_PUBLIC_API_URL=http://localhost:4000/api
   ```

   The Sentry, Grafana and SMTP values can stay empty.

   Uncomment `SEASON_LEAGUE_IDS=2,5` to play two leagues instead of all 13: minutes instead of hours, and far less disk.

2. Start everything:

   ```bash
   make up-dev
   ```

   This builds the images, starts PostgreSQL, applies the migrations (schema and reference data), then starts the backend, the frontend and the scheduler. The frontend and backend reload when you edit their code.

3. Open:

   | What              | URL                              |
   | ----------------- | -------------------------------- |
   | Site              | http://localhost:3000            |
   | API               | http://localhost:4000/api        |
   | API docs (Swagger)| http://localhost:4000/api/docs   |
   | Grafana           | http://localhost:3001            |

Clubs, leagues and the map are there as soon as the migrations finish. Matches take longer. On first start the scheduler sets up the season one league at a time (teams, players, fixtures). After that, every 60 seconds it plays the matches whose start time has passed. Until a league is set up, its championship pages have no teams or results. `make season-progress` and `make match-progress` show how far along it is.

`make logs-dev` follows the logs, `make down` stops everything, and `make clean` also deletes the database.

## Checks

Lint and typecheck run outside Docker, from inside each project, after `npm ci`:

```bash
cd apps/backend && npm ci && npm run lint && npm run typecheck
cd apps/frontend && npm ci && npm run lint && npm run typecheck
```

The backend's `npm run test` and `npm run build` start with `prisma generate`; once the containers have run, run those two inside the backend container:

```bash
docker compose -f docker/docker-compose.yml --env-file .env exec backend npm run test
```

## Documentation

- [Architecture](docs/architecture.md): the overview, start here
- [API](docs/api.md) and its [OpenAPI snapshot](docs/openapi.json)
- [Data model](docs/data-model.md)
- [Data pipeline](docs/data-pipeline.md): the static-data import and the match simulator
- [Frontend](docs/frontend.md) and its [conventions](docs/frontend-conventions.md)
- [Frontend/backend boundary](docs/boundary.md)
- [Infrastructure](docs/infrastructure.md), [CI/CD](docs/ci-cd.md), [Observability](docs/observability.md), [Operations](docs/operations.md)
