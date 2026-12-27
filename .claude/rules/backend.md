---
description: NestJS 11 on Express 5, Prisma 7, time zones and logging — version traps, then this project's backend conventions.
paths:
  - "apps/backend/**/*.ts"
  - "apps/backend/prisma/schema.prisma"
---

# Backend

Upstream sections describe the libraries. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream: Express 5, under Nest 11

Nearly all Express material online describes Express 4.

- Wildcards are named: `/*splat`, not `/*`; in middleware paths too, `*splat`, not `(.*)`. The parameter is an array: `/x/y` gives `{ splat: ["x", "y"] }`.
- Optional segments use braces: `/:file{.:ext}`, not `/:file.:ext?`. Regular expressions in a path are unsupported: pass an array of paths.
- `req.params` has a null prototype, and an unmatched parameter is absent rather than `undefined`.
- `req.query` is parsed by the `simple` parser, so `?filter[a]=b` is one flat key, and it is a getter: nothing can write to it.
- `req.body` is `undefined`, not `{}`, when no parser ran.
- A rejected promise in an async handler reaches the error pipeline by itself: no `.catch(next)`.
- Removed: `res.json(obj, status)`, `res.send(status)`, `res.redirect(url, status)`, `req.param()`, `app.del()`.

## Upstream: Nest 11

- `Reflector.getAllAndOverride` returns `undefined` when no target carries the metadata, although its declared type does not say so.
- Termination hooks run in the reverse order of the initialisation ones. Global middleware runs before middleware registered by imported modules.
- Dynamic modules are identified by object reference, not by a hash: a test overrides by token.
- `@nestjs/cache-manager` 3 sits on `cache-manager` 7, built on Keyv: an external store is a Keyv adapter, not a `store` option.
- `@nestjs/terminus` 11 replaces the `HealthIndicator` base class with `HealthIndicatorService`.

## Upstream: Prisma 7

Almost every example online predates it.

- The provider is `prisma-client`, with a required `output`. Import from the generated path, never from `@prisma/client`.
- `prisma generate` is never implicit. "Property does not exist on PrismaClient" after a schema change means it has not run.
- A driver adapter is mandatory: `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`. The pool is `pg`'s, with other defaults than Prisma 6: under timeouts, configure the pool.
- The datasource URL lives in `prisma.config.ts`, and `.env` is not loaded automatically.
- Removed: `$use` (use Client Extensions), the metrics preview, `--skip-generate` and `--skip-seed` on `migrate dev`, automatic seeding.
- `migrate dev` can drop and recreate data. `migrate deploy` only applies committed migrations.
- Prisma 7 does not require ESM: each package has a `require` entry point. No migration from CommonJS is needed on its account.
- A rename in the schema is often emitted as drop-and-create, which loses the data: read the generated SQL.
- `$queryRaw` binds its parameters only as a tagged template.

## Upstream: `date-fns-tz` 3

- `formatInTimeZone(instant, zone, pattern)` displays an instant. `fromZonedTime(wallClock, zone)` turns a wall-clock time into the UTC instant.
- `toZonedTime` returns a `Date` shifted so that its local fields read as the zone's. Read calendar parts from it; never store, serialise or compare it.
- A day is not 24 hours across a DST change: calendar questions take calendar functions.

## Project conventions

**Configuration**

- `[project]` There is no `@nestjs/config` and no config layer: `process.env` is read where it is used. Adding a layer is an architectural change.
- `[project]` A fallback only where a default is right in most environments (`PORT`). Never for a connection string, a DSN or a secret the running application needs: validate at startup and fail loudly. At runtime, an empty string is not a value.
- `[project]` Tooling that connects to nothing must work without a connection string. `prisma.config.ts` is loaded by every Prisma CLI command, and `prisma generate` runs in builds and tests with `DATABASE_URL` unset, so its `?? ""` is deliberate: keep it, and never throw there. The runtime requirement is enforced in `prisma/prisma.service.ts`, and `migrate` fails by itself on an empty URL.

**Endpoints**

- `[project]` A collection endpoint is paginated by default. An unpaginated one is an exception, justified by a bounded reference dataset and a consumer that needs all of it at once. `GET /clubs/all` is such an exception, for the map and the sitemap: keep it unpaginated.

**Errors**

- `[project]` An exception message is written for the maintainer, never for a user. It carries identifiers (which entity, which id), and no user-facing prose, personal data, credentials or echoed raw input: it goes to logs and to Sentry.
- `[project]` Services throw Nest's HTTP exceptions directly. There is no domain-error layer and no `Result` type.
- `[project]` Throw at the edge of the service method, in its guard clause, not in a private helper further down.
- `[project]` `AllExceptionsFilter` owns the shape of the error body and the hand-off to Sentry. A controller never builds an error response.

**Modules and names**

- `[project]` `common/` never imports from `modules/`.
- `[project]` Files carry Nest's role suffix: `x.controller.ts`, `x.service.ts`, `x.module.ts`, `dto/x.response.dto.ts`.
- `[project]` A feature has one name in `modules/`, in the frontend's `features/` and in its messages. No lint rule checks a backend name.
- `[project]` No `I` prefix on an interface, no `T` prefix on a type alias. A boolean reads as an assertion: `isReady`, `hasResult`.
- `[principle]` One concept has one word, from the column and the DTO to the generated type and the React prop.
- `[principle]` The competition's time zone has one definition, `COMPETITION_TIME_ZONE`. It is passed as an argument, and the process's own zone decides nothing.

**Doc comments**

- `[principle]` TSDoc, as in the frontend (`docs/frontend-conventions.md`, *Docstrings*): a free-text summary, `@param name - text`, `@typeParam`, no type in a tag, never `@description`. No lint rule checks it in the backend.
