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

This runs the next version, still empty: a waiting page, an API that only reports its health and an engine that plays nothing yet. To run the version it replaces, use the branch `v0`.

You need Docker with Compose and `make`. There is nothing to configure, but ports 3000 and 5432 must be free.

```bash
make up      # builds the images, starts them and waits until the site answers
make down    # stops them, the database stays
```

| What              | URL                            |
| ----------------- | ------------------------------ |
| Site              | http://localhost:3000          |
| API               | http://localhost:3000/api      |
| API docs (Swagger)| http://localhost:3000/api/docs |

`make logs` follows the logs and `make psql` opens the database.

## Checks

```bash
make check-web    # lint, types, tests and build; also check-api and check-engine
make e2e          # the end-to-end journeys, against the running stack
```

## Documentation

- [Architecture](docs/architecture.md): the overview, start here
- [API](docs/api.md) and its [OpenAPI snapshot](docs/openapi.json)
- [Data model](docs/data-model.md)
- [Data pipeline](docs/data-pipeline.md): the static-data import and the match simulator
- [Frontend](docs/frontend.md) and its [conventions](docs/frontend-conventions.md)
- [Frontend/backend boundary](docs/boundary.md)
- [Infrastructure](docs/infrastructure.md), [CI/CD](docs/ci-cd.md), [Observability](docs/observability.md), [Operations](docs/operations.md)
