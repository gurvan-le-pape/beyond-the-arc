# Beyond The Arc

> `main` is being rebuilt as V1, the next version of the site.
> The site people visit is on the branch [`v0`](https://github.com/gurvan-le-pape/beyond-the-arc/tree/v0).

French basketball, simulated. The leagues, committees and clubs are real, from the French federation's public site. The seasons, teams, players and matches are generated, and an engine plays each match live when its time comes. Anyone can read everything, without an account. Live at [beyondthearc.app](https://beyondthearc.app).

## Stack

| Part     | Technology                                                                            | Code                              |
| -------- | ------------------------------------------------------------------------------------- | --------------------------------- |
| Site     | Next.js 16, React 19, Tailwind 4                                                      | `apps/web`                        |
| API      | NestJS 12, public and read-only                                                       | `apps/api`                        |
| Engine   | Python 3.14, the only program that writes: the seasons, then the matches              | `apps/engine`                     |
| Database | PostgreSQL 18                                                                         | `infra/k8s/v1`                    |
| Ops      | k3s, Argo CD, Terraform, Ansible, Docker Compose, GitHub Actions, Prometheus, Grafana | `infra`, `docker`, `.github`      |

The engine makes a season; the site and the API only start and answer. [The order they are built in](docs/build-order.md) says what comes next.

## Run it locally

You get a waiting page, an API that only reports its health and an engine that writes a season but does not play its matches yet.

You need Docker with Compose and `make`. There is nothing to configure, but ports 3000 and 5432 must be free.

```bash
make up      # builds the images, starts them, waits for the site and writes a season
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

- [Build order](docs/build-order.md) and [launch list](docs/launch.md)
- [Infrastructure](docs/infrastructure.md), [CI/CD](docs/ci-cd.md), [Operations](docs/operations.md), [Rebuilding staging](docs/rebuild-staging.md)
- [The federation's data](docs/data-pipeline.md): where the real clubs come from
- [Decision records](docs/adr/README.md)
