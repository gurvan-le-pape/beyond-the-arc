# Beyond The Arc — Architecture Overview

> A technical overview of the project: what it is, how it is structured, the key decisions made, and pointers to deeper documentation for each area.

---

## What it is

**Beyond The Arc** is a basketball data platform modelling the French competition structure — from national leagues down to departmental divisions. It covers the full hierarchy of organisations (leagues, committees, clubs), teams, players, and matches.

Key features include:

- Championship pages with standings, pools, and match results
- Player and team profile pages with shot charts
- Match pages with detailed statistics
- Search: an Explore page with a tab each for players, teams and matches, and a quick search in the header over clubs, teams and players
- An interactive map of France with region and department boundaries, letting users browse clubs geographically

The data is a mix of static reference data (the competition structure, organisations, geography) and dynamically generated data (match results, player statistics, shot charts), reflecting the reality of a platform where some things rarely change and others are produced continuously.

---

## System overview

```
          Cloudflare (proxy, TLS, Access for Grafana)
                              │
┌─────────────────────────────┼────────────────────────────┐
│  k3s, single node (CX33)    ▼ Traefik                    │
│                                                          │
│  ┌─────────────┐   ┌─────────────┐   ┌───────────────┐   │
│  │  Next.js 15 │   │  NestJS 11  │   │  PostgreSQL   │   │
│  │  (frontend) │-->│  (backend)  │-->│  (database)   │   │
│  └─────────────┘   └─────────────┘   └───────────────┘   │
│                                              ^           │
│                                       ┌──────┴──────┐    │
│                                       │  Python     │    │
│                                       │  scheduler  │    │
│                                       └─────────────┘    │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │  Observability: Prometheus · Loki · Alloy · Grafana│  │
│  └────────────────────────────────────────────────────┘  │
│  Argo CD deploys all of it from this repository          │
└──────────────────────────────────────────────────────────┘
          PostgreSQL's WAL and base backups ──▶ Cloudflare R2
```

Production runs on single-node k3s, every component deployed by Argo CD from this repository; locally, the same images run on Docker Compose. There is no separate staging environment — see [Known limitations](#known-limitations). Why it is built this way: [architecture decision records](./adr/README.md).

---

## Stack

| Layer          | Technology                                                          |
| -------------- | ------------------------------------------------------------------- |
| Frontend       | Next.js 15, React 19, TanStack Query, MapLibre GL, D3, Tailwind CSS |
| Backend        | NestJS 11, Prisma 7, Node.js 24                                     |
| Database       | PostgreSQL 18, CloudNativePG, backups to Cloudflare R2              |
| Data pipeline  | Python (scheduling, simulation, generation)                         |
| Infrastructure | k3s, Argo CD, Traefik, cert-manager, Terraform, Ansible, Hetzner, Cloudflare; Docker Compose locally |
| CI/CD          | GitHub Actions (self-hosted runners), GitHub Container Registry     |
| Observability  | Prometheus, Loki, Alloy, Grafana, Sentry                            |
| Code quality   | ESLint, SonarCloud                                                  |

---

## Repository structure

```
.
├── src/
│   ├── backend/          # NestJS API
│   │   └── db/python/    # Data pipeline (scheduler, generators, simulators)
│   └── frontend/         # Next.js app
├── docker/               # Dockerfiles, Compose files (dev, prod), deploy.sh,
│                         # nginx, and config/ shared by both observability stacks
├── scripts/              # ci/ (CI helper scripts), ffbb-import/ (the static-data scraper)
├── infra/
│   ├── k8s/              # everything in the cluster, deployed by Argo CD
│   ├── ansible/          # the hosts
│   └── terraform/        # Hetzner, Cloudflare, GitHub
└── docs/                 # This documentation; adr/ for the decisions
```

---

## Frontend structure

The frontend is a Next.js 15 app using the App Router with a `[locale]` dynamic segment for internationalisation. The data pages live under `app/[locale]/(chrome)/(public)/`; the site pages (`about`, `architecture`, `docs`, `product`) sit beside that group in `(chrome)/`, and the club map is `app/[locale]/(fullscreen)/map`:

```
(public)/
├── championships/[championshipId]   # Standings, pools, results
├── matches/[matchId]                # Match detail and stats
├── organizations/
│   ├── clubs/[clubId]
│   ├── committees/[committeeId]
│   └── leagues/[leagueId]
├── players/[playerId]               # Player profile and shot chart
├── search/                          # Global search
└── teams/[teamId]                   # Team profile and shot chart
```

Notable frontend decisions are covered in → [`frontend.md`](./frontend.md)

---

## Backend structure

The NestJS backend exposes a REST API consumed by the frontend. It uses Prisma as the ORM against PostgreSQL.

The API is documented via Swagger (`@nestjs/swagger`), available at `/api/docs` on the backend. Hand-written documentation for API design decisions (endpoint structure, response shaping, pagination) is in → [`api.md`](./api.md)

### Request lifecycle

A `GET /api/players/42` passes through these steps in this order. Every piece lives in `src/backend/common/`, and all but the cache are global, wired in `configureApp` (`common/utils/app-bootstrap.util.ts`) and `app.module.ts`.

```
request
  │  pino-http             one log line per request, with its x-request-id
  ▼
UndeclaredQueryGuard       guards/       400 for any query string on a route with no query DTO
  ▼
TransformInterceptor       interceptors/ outermost: wraps the result as { data }
HttpMetricsInterceptor     interceptors/ request count and duration, for Prometheus
CacheInterceptor           interceptors/ per route, keyed by URL; a hit returns here
  ▼
ValidationPipe             (global)      the query DTO: whitelist, transform, 400 on anything else
ParseEntityIdPipe          pipes/        an int4 id or a 400
  ▼
controller → service → Prisma → PostgreSQL
  ▼
… back out through the interceptors: the cache stores the bare payload, Transform adds { data }

any exception, from any step:
AllExceptionsFilter        filters/      the error body (never enveloped), Sentry for 5xx
```

Nest runs guards, then interceptors, then pipes, so a cache hit skips validation and the handler. That is safe because only a request that passed validation ever fills the cache, and the guard has already rejected junk parameters that would add keys. The health routes' 503 goes through `HealthCheckExceptionFilter` instead and is enveloped. The conventions each step enforces are in [`api.md`](./api.md), and the logging and metrics are in [`observability.md`](./observability.md).

---

## Data model

The domain models the French basketball competition hierarchy:

- **Organisations**: leagues (one per region), committees (one per department), clubs
- **Championships**: one season of one competition, divided into divisions and pools
- **Teams**: a club's entry in one pool; standings are computed from the pool's results
- **Players**: belong to teams; a match's box score holds each player's stat line
- **Matches**: have events (shots, fouls, substitutions) used for shot charts, and may be forfeited
- **Geography**: a league carries its region and a committee its department; their GeoJSON boundaries ship with the frontend for the map

Full schema and modelling decisions are in → [`data-model.md`](./data-model.md)

### The competition time zone is mirrored in three languages, on purpose

Every match instant is stored in UTC. Its wall-clock meaning is defined in one zone — `Europe/Paris` — because the competition is French: a date filter of `2026-02-05` means the French calendar day, not the server's, which is UTC in the container and whatever a laptop is set to in development.

Every image sets `TZ=UTC` in each of its final stages, since each starts from a fresh base image: date logic must give the same answer whatever zone the host is in.

That identifier is named once per language, and the three are **deliberately not shared**:

| language | constant | file |
| --- | --- | --- |
| backend (TS) | `COMPETITION_TIME_ZONE` | `src/backend/common/constants/competition-time-zone.ts` |
| frontend (TS) | `COMPETITION_TIME_ZONE` | `src/frontend/shared/utils/helpers/date-helpers.ts` |
| scheduler (Python) | `PARIS` | `src/backend/db/python/utils/schedule_utils.py` |

No cross-language mechanism exists in this repo and none was invented for one string. An environment variable would turn a compile-time constant into a runtime input, so a typo becomes a production bug instead of a build failure; a code generator is new build machinery for a value that has never changed. This is the posture the repo already takes for the enum lists mirrored between backend and frontend.

The cost this accepts is that a change means editing three files. It is written down here so the duplication is not mistaken for an oversight and "fixed" into a shared runtime input.

One deliberate exception: `matches.service.spec.ts` imports neither the backend constant nor the zone name — it writes its expected instants out as literal UTC timestamps. The spec is the oracle for that constant: importing it, or recomputing the expected instants from the zone, would compare the implementation with itself.

Every other assumption the scheduler, backend and frontend make about each other without a check behind it is listed in → [`boundary.md`](./boundary.md)

---

## Data pipeline

The data in Beyond The Arc comes from two distinct sources, each handled differently.

**Static data — Prisma migration**
The competition structure (leagues, committees, clubs, geography) changes rarely and is real French basketball data, scraped from FFBB's public site and geocoded via France's BAN API (`scripts/ffbb-import/`), seeded by the `1_seed_static_data` Prisma migration alongside the schema.

**Dynamic data — Python scripts**
Match results, player statistics, and shot chart data are generated and updated by a Python scheduler, a Deployment of its own in production (`scheduler`, one replica). It contains:

- `generation/` — season schedule generation, match generation, playtime generation
- `simulation/` — match simulator with a game state manager and event generator
- `db/repositories/` — database access layer for the pipeline

The scheduler runs continuously and is restarted if it stops. `matches.status` keeps a match from being generated twice, and season setup skips a league that already has teams this season.

More detail in → [`data-pipeline.md`](./data-pipeline.md)

---

## Infrastructure and deployment

Production is single-node k3s on a Hetzner CX33, behind Cloudflare. CI builds the images once per `main` commit, scans and starts them, and pushes them to the GitHub Container Registry; Argo CD Image Updater picks the newest within two minutes and Argo CD rolls it out, the database migration first. CI never connects to the cluster. The servers, DNS and repository settings are Terraform, the hosts are Ansible, and everything in the cluster is in `infra/k8s`.

More detail in → [`infrastructure.md`](./infrastructure.md) and [`ci-cd.md`](./ci-cd.md)

---

## Observability

The backend uses Pino for structured JSON logging, Sentry for error tracking (frontend and backend), Prometheus for metrics, Loki for log aggregation (shipped by Alloy in the cluster, Promtail locally), and Grafana for dashboards and alerting.

Full detail in → [`observability.md`](./observability.md)

---

## Known limitations

**No hosted staging environment.** The dev environment is local (`docker-compose.dev.yml`), and there is no hosted environment between it and production. Changes that pass CI on `main` reach production within minutes. A hosted staging environment would allow testing infrastructure changes and alerting rules without risk to production.

**Simulated data.** Match data is generated by a simulator rather than sourced from a live feed. This is intentional for a portfolio project — it allows the full platform to function with realistic data without requiring access to a real data provider.

**Single node.** Everything runs on one k3s node, with one PostgreSQL instance. There is no horizontal scaling, load balancing, or database replication; recovery from a lost host is a rebuild with Ansible and a restore from R2. For the current scope this is appropriate, but it is a deliberate constraint rather than an oversight.
