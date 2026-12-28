---
description: The public API. Rules with their checks, then the library traps.
paths: ["apps/api/**"]
---

# API

New address: skill `add-endpoint` (from step 4). The 22 addresses and what each returns: `docs/openapi.json`.

| Rule | Checked by |
|---|---|
| Only the 22 approved addresses, all GET under `/api`, plus health and `/metrics` | route test, to port, to adapt |
| One feature uses another only through what that one declares | dependency-cruiser, to write |
| Every query binds one validated class; unknown parameters refused | conventions test, to port |
| Integers `@IsInt` with bounds; enums `@IsEnum` on the shared constants; text search is `search` | conventions test, to port |
| `search` matches the stored search text: no case, accents or punctuation, every word, exact name first, players from 3 characters; no letter or digit is refused | HTTP test ("saint-étienne", "Saint Etienne", "U15 girls"), to write |
| A thing is returned as itself, a bounded list as a list, a page as `{ items, page, limit, total, totalPages }`, limit at most 100 | conventions test, to adapt (today checks `{ data }`) |
| Errors are `application/problem+json` (RFC 9457) with stable types; a failed health check keeps its own body | `test/app.spec.ts` for an unknown address and a fault; the other kinds, to write |
| A list answers `[]` when empty; only a by-id address answers 404 | conventions test, to port |
| Response classes are real nested classes; nullable fields say so | swagger test, to port |
| A player: name, position, category and figures at every age; `age` (whole years, Paris date) from 18; `heightCm` only if measured at 18 or later, whatever the age today; both `null` when withheld; no birth date, ever | the database works out `public_height_cm`, and `height_cm` is closed to the API (`test/database/players.spec.ts`): a Prisma query of `registrations` names its columns, or omits `height_cm`. HTTP test over every player-bearing answer, stream included: a 17-year-old in a senior team, a birthday, last season's height, to write |
| Reads that must agree (score, plays, statistics, table) come from one instant: a short REPEATABLE READ transaction, one client passed through | integration test: a match finishing during the read, to write |
| The engine's notes are never read, and nothing of a `no_result` match's live row is shown | the API's role cannot read `engine_notes` nor its version (`test/database/live.spec.ts`): a Prisma query of `live_matches` names its columns, or omits those two. HTTP test of a `no_result` match, to write |
| A list in pages ends its order with the id | HTTP test: equal names across two pages, to write |
| The rank shown is shared on points then difference; how a tie was decided is read from the engine's record, never worked out here | shared examples, to write |
| Best performances: players 18 or over on the match day by birth date; highlights: senior matches; both chosen on the server | integration test with a 17-year-old in a senior team, to write |
| Only four answers kept 30 s in memory (`/stats`, `/clubs` unfiltered, `/matches/days` unfiltered, `/players/best`); a failure is never kept; no Redis | test listing cached routes, to write |
| Every answer sets its `Cache-Control`; the stream is never kept | HTTP test, to write |
| The stream sends a keep-alive every 30 s and closes within the shutdown bound | stream test, to write |
| No rate limit in the API; stream limits sit at Traefik; a ceiling per process answers "too many" | stream test, to write |
| No `/seasons`: one shared lookup gives the latest season and refuses an unknown one; visitors asking at once share one calculation | integration test, to write |
| The API's pool size and wait, a `statement_timeout` on the API's role only (never the database or the engine's role), one request deadline for ordinary reads (not the stream or probes); values measured | startup test; a stream that outlives the deadline, to write |
| The ranking passes the same worked examples as the engine | the examples of `fixtures/ranking`, which the engine's tests read; the API's test, to write |
| An engine write is read back correctly through HTTP | integration test, to write |
| Answers match independent product examples and the OpenAPI | HTTP tests, to write |
| Each integration test brings its own data on a disposable `_test` database | `test/database/disposable.ts`, which refuses a server that is not local; a run in another order, to write |
| The compiled server boots and serves; ready is 503 without the database | `images-check` |
| It shuts down | `images-check`, to write |
| No breaking change to the public API without a decision | OpenAPI diff against the last release, to write in step 7, active from `v1.0.0` |
| A DTO change regenerates `docs/openapi.json` and the web's types | `contracts`, to port |

## Read in review

- A route under another resource lives in that resource's controller and calls the owning module's service.
- The controller passes its query class to the service as is.
- "The club already has a team there" looks at the division right above only.
- A match says whether its round is over; tables give the difference used for their order and the forfeits. Teams level at a deciding place read "possible" until the next season exists.
- A `no_result` match is sent as such ("Not played"), counts in no table and shows nothing of its saved point: live rows are read only for a match whose status is live (HTTP test, to write).

## Library traps

From each library's documentation at the version named, read 2026-12-27. "Tried" marks what was also run.

**Nest 12.** Core packages ship as ESM only. Jest loads them only on Node 24.9 or later **and** with `NODE_OPTIONS=--experimental-vm-modules`, even from CommonJS code (tried on 24.24: without it, "Must use import to load ES Module"). Lifecycle and shutdown hooks run by module hierarchy level. Terminus: the legacy indicator API is gone, use `HealthIndicatorService` with `up()`/`down()`. A subclass with its own constructor no longer inherits `@Optional()`. `ArgumentMetadata` is generic. `ConsoleLogger` structured params are on by default. Companion packages follow their own versions; Swagger 12.1, Terminus 12.2 and nestjs-pino 5.3 accept 12 (tried together).

**Nest's Node adapter** (`@nestjs/platform-node`). Express is still what Nest takes when none is given: pass `new NodeAdapter()` to `NestFactory.create()` **and** to `createNestApplication()` in tests, which otherwise need Express. Unlike Express: routes match by specificity, not by order; paths are case-sensitive; a returned string is `text/plain`; no `ETag` and never a 304. Most Express-style helpers exist, not all (`res.vary()`, `res.location()`, `req.accepts()` do not). A route parameter over 100 characters is a 414, a body over 100 kB a 413. `trustProxy` stays unset, since nothing here may use a visitor's address (ADR 0006); it takes addresses, not a number of hops. Idle connections close after 5 s: `keepAliveTimeout` must outlast the proxy's, or it answers 502.

**Prisma 7.10.** Install `prisma@7`, `@prisma/client@7`, `@prisma/adapter-pg@7`: npm's latest `prisma` is 8, another program that does not read `schema.prisma`. Provider `prisma-client` with an `output`; import from the generated path. `prisma generate` is never implicit, seeding neither. A driver adapter is required (`PrismaPg`); the pool is `pg`'s, which waits for a connection for ever by default: configure it. Invalid TLS certificates are refused. URL in `prisma.config.ts`, `.env` not loaded. `$use` gone, use extensions. A rename can be emitted as drop and create: read the SQL. `$queryRaw` binds only as a tagged template. Lists in a row and generated columns read well when the schema file comes from `prisma db pull`; written by hand, a generated column makes `migrate diff` propose SQL PostgreSQL refuses (tried). A broken CHECK is error `P2039`, with the constraint's name only in its message.

**Jest 30.** `--testPathPatterns`. Matcher aliases gone (`toBeCalled`, `toThrowError`). `jest.mock` does not reach an ES module: `jest.unstable_mockModule`. `using spy = jest.spyOn(…)` restores itself.

**TypeScript 6.0.** `types: []` by default: name `node` and `jest`. No `baseUrl`. `rootDir` is the tsconfig's folder: say `./src`, or the build lands in `dist/src`. `noUncheckedIndexedAccess` is not a default, we set it: read test rows through `take` and `only`.
