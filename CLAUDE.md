# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Beyond The Arc** — a basketball data platform modelling the French competition structure (leagues → committees → clubs → teams → players → matches). Frontend is Next.js 16, backend is NestJS 11 + Prisma over PostgreSQL, with a Python scheduler generating match/stat data. Full architecture writeup: `docs/architecture.md` (and `docs/api.md`, `docs/data-model.md`, `docs/data-pipeline.md`, `docs/frontend.md`, `docs/infrastructure.md`, `docs/ci-cd.md`, `docs/observability.md`). Why the platform is built the way it is: `docs/adr/`. Production runs on single-node k3s, driven from `infra/k8s` (Argo CD), `infra/ansible` (the hosts) and `infra/terraform` (Hetzner, Cloudflare, GitHub), each with its own README.

The API is read-only and fully public — no auth.

## Commands

Locally, the **services** run in Docker Compose — dev servers, database, scheduler, migrations — and `make` targets wrap `docker compose` (see `Makefile`). Production does not: it runs the same images on k3s. The **static checks do not**: after an `npm ci` in the project, lint, format, typecheck, `check:messages` and both builds run bare-metal. That is what CI does — the check jobs run `npm ci` in `apps/backend`, `apps/frontend` or the repo root, on a runner with no compose stack.

Run them from inside the owning project, not the repo root: ESLint walks up from the cwd for its flat config, so from the root it exits **2** — a configuration error, not a lint failure — and Prettier reads its ignore files from the cwd only, so each project's format scripts name the root's `.gitignore` and `.prettierignore` with `--ignore-path`. The one local exception is the backend's `npm run test` and `npm run build`: both begin with `prisma generate`, which fails `EACCES` on a machine that has run the containers, since `apps/backend/prisma/generated/` is then owned by root. Run those two in the container.

```bash
make up-dev              # start all services in dev mode (rebuilds)
make dev-frontend        # npm run dev inside the frontend container
make dev-backend         # npm run start:dev inside the backend container
make logs-dev            # tail logs
make down                # stop containers
make refresh-static-data # re-scrape FFBB and regenerate the static-data migration (host-side, ~1h20)
make e2e                 # end-to-end journeys (e2e/) against the running dev stack
```

Backend (`apps/backend`):
```bash
npm run test                        # prisma generate && jest
npx jest path/to/file.spec.ts       # run a single test file
npm run test:integration            # test/integration against a real PostgreSQL; setup in docs/ci-cd.md
npm run typecheck                   # tsc --noEmit -p tsconfig.json — covers specs, ~2s, no prisma generate
npm run lint                        # eslint '**/*.ts'
npm run lint:fix                    # eslint --fix + prettier --write
npm run build                       # prisma generate && nest build
```

Frontend (`apps/frontend`):
```bash
npm run lint
npm run lint:fix                    # same two steps as the backend's
npm run typecheck                   # tsc --noEmit && tsc -p tsconfig.scripts.json
npm run build
npm run mutate -- --mutate "a.ts,b.tsx"   # Stryker on named files; by hand, never in CI — .claude/skills/mutation-check
```

Scheduler (`apps/scheduler`) — pytest, in the image the scheduler runs on. `tests/season_sample.py` simulates a seeded sample of matches with no database and prints per-team, per-game averages, since the simulator's behaviour is only observable in aggregate. `tests/season_sample.txt` commits that report and `test_season_sample` fails when the output differs: a change meant to alter the simulator runs `python -m tests.season_sample --write` and commits the file, so the PR diff shows how every average moved; a refactor leaves it untouched. A replacement engine is held to `tests/engine_acceptance.py` instead, the statistical criterion of ADR 0008, against the committed `tests/engine_baseline.json`:
```bash
docker run --rm -v "$PWD/apps/scheduler":/app -w /app -e PYTHONDONTWRITEBYTECODE=1 python:3.14-slim \
  sh -c 'pip install -q -r requirements-dev.txt && python -m pytest && python -m tests.season_sample'
```

End-to-end journeys (`e2e/`, Playwright) run in CI against the production images over a seeded league; locally, from the repo root, `E2E=1 scripts/ci/boot-check.sh` builds the images, seeds, and runs them. Setup in `docs/ci-cd.md`. Before calling a behavioural change done, follow the `verify` skill: run the app, run the journeys, and check the change's own effect.

Root-level `npm run quality` prints the knip and jscpd reports (`quality:knip`, `quality:dup` run one). They are measurements: nothing fails on them. `npm run quality:deps` runs dependency-cruiser, whose module-boundary rules do fail the build. See `docs/ci-cd.md`.

`no-unnecessary-condition`, `max-lines-per-function`, `max-params`, `max-depth` and `sonarjs/no-nested-conditional` are `error` in both ESLint configs, and so is `sonarjs/cognitive-complexity`; the backend also keeps cyclomatic `complexity`. The violations that predate them are counted per file and rule in each project's `eslint-suppressions.json`. A new violation fails lint, in a file listed there or not. Fixing a listed one makes lint exit **2** until `npm run lint:prune` lowers the count and the file is committed; here that exit code is not a broken config. Never add to the baseline to get a change through. `noUncheckedIndexedAccess` is on in both projects: a value read from an array or a record may be `undefined`. A test reads the items it needs through `take` (`test/integration/harness.ts` in the backend, `testing/take.ts` in the frontend) and the backend's integration tests a query's one row through `only`; both fail on a missing item instead of passing `undefined` on. A guard the types call unnecessary but the runtime needs (a cast over parsed JSON, an exception filter that must not throw) stays, with an inline disable saying why.

In `apps/backend`, `npm run barrels` (or `make barrels` from the root) regenerates the barrel `index.ts` files under `common/` via barrelsby — needed after adding a file there. It then runs `eslint --fix` over those barrels, because barrelsby writes its own `@file` banner and drops the `// apps/backend/...` path comment. Regeneration is one-shot: barrelsby 2.8.1 ships no watch mode. The frontend has no barrels.

## Rule files

`.claude/rules/` holds six files, each loaded through its `paths` frontmatter when a matching file is read: `backend.md`, `frontend.md`, `styling-and-maps.md`, `typescript-and-lint.md`, `testing.md` and `security.md`. Each keeps two kinds of content apart:

- **Upstream** sections say how a library behaves at the major version installed: the traps where most examples online are wrong (Express 5 routes, Prisma 7's adapter, Tailwind 3 rather than 4, TypeScript 6's defaults, Jest 30's flags). They come from upstream documentation, not from how this code uses the library, so that a divergence stays visible.
- **Project conventions** sections say how this repository uses them. `[project]` is a decision the maintainer stated; `[manifest]` is what the repository contains today, a fact and not a choice to defend; `[principle]` is general practice. A convention is a current decision, open to review: being written there is no evidence that it is right.

A rule already stated in this file, in `docs/`, or by a lint rule is not repeated there.

Where sources disagree:

1. **Machine enforcement** (the custom ESLint rules, `app.conventions.spec.ts`, the `contracts` CI job) — not an opinion, it fails the build.
2. **This file** — project decisions, stated by the maintainer.
3. **`.claude/rules/`** — its upstream sections are authoritative on library and version behaviour, and blind to project decisions; its project conventions yield to this file.

A conflict between 2 and 3, or between a rule and the code, is a signal, not noise: one of them is stale or overreached. Surface it rather than silently picking one. Do not edit a rule file to match what the code currently does — that inverts the whole point.

## Repository-specific conventions

These are enforced by custom ESLint rules in `apps/backend/eslint-rules/` and `apps/frontend/eslint-rules/`, so violations fail lint/CI, not just style review:

- **File path header comment**: every `.ts`/`.tsx` file in `apps/backend` and `apps/frontend` must start with a comment giving its own path from the repo root, e.g. `// apps/backend/modules/teams/teams.service.ts`. Autofixable via `lint:fix`.
- **Backend barrel imports required**: import from the barrel (`@common/dto`) rather than a direct file path. Autofixable. The rule covers the barrels under `common/`, read from disk; a module's own DTOs have no barrel and are imported by file.
- **Frontend imports name the defining file** (`@/shared/components/primitives/Grid`), or a composite folder's path (`.../detail/match-card`). There are no frontend barrels: `enforce-component-folder-structure` rejects an `index.ts`, and `no-cross-composite-import` keeps a composite's internals private.
- **Frontend component organization** (structure of `features/*` — composite folders with `index.tsx` roots, hooks/types placement, depth cap, naming): defined in `docs/frontend-conventions.md`, enforced by the structure rules in `apps/frontend/eslint-rules/`.

One more has no rule behind it:

- **English everywhere** except the values in `messages/`: identifiers, comments and commit messages, in the Python scheduler and `scripts/ffbb-import/` as in TypeScript.

## Backend architecture

How the backend is built: `docs/architecture.md` and `docs/api.md`. The rules:

- Feature modules live under `apps/backend/modules/<feature>/`, each with its controller, service, module and `dto/`; `competitions/` and `organizations/` are folders grouping modules, not modules. Each URL prefix has one controller: a route under another resource (`/pools/:id/matches`, `/teams/:id/shots`) lives in that resource's controller and calls the owning module's exported service.
- **Migrations** (`docs/data-model.md`): change `apps/backend/prisma/schema.prisma`, then `npx prisma migrate dev --name <change>`; CHECK constraints and partial indexes are hand-written in migration SQL, since PSL cannot express them. Never edit an applied migration: `migrate deploy` silently ignores the edit everywhere it already ran, and the `contracts` CI job refuses it (`make refresh-static-data` is the one sanctioned exception). A migration runs while the site stays up, so it leaves a schema the running backend still works with (`images-check` starts the previous release on it), and a backfill over a large table runs in batches after the deploy. A migration file is not atomic: one that must be all-or-nothing says `BEGIN`/`COMMIT` itself.
- A match's box score is a JSONB column the database only knows is an object: read it through `parseBoxScore` (`common/utils/box-score.mapper.ts`), never by hand.
- Every successful response is `{ data }` and nothing else (`TransformInterceptor`); paginated endpoints carry their pagination numbers inside `data`. Errors go through `AllExceptionsFilter`, which also reports to Sentry.
- **API conventions** (enforced by `app.conventions.spec.ts` and `app.swagger.spec.ts`; new-endpoint checklist in `docs/api.md`): every `@Query()` binds a validated DTO class (no primitives, no inline pipes); paginated DTOs extend `PaginationQueryDto` (max limit 100, defaults via `resolvePagination`); a controller passes its query DTO to the service as is, with no parallel filter type; enum params use `@IsEnum` against `common/constants`; integers use `@IsInt`; name search is always the `search` param; list endpoints return `[]` on empty, only by-id endpoints 404; response DTOs use real nested classes (never `type: Object`) and `@ApiProperty({ nullable: true })` for nullable-but-present fields.
- **OpenAPI contract**: after any DTO change, regenerate `docs/openapi.json` (`npm run build && node dist/scripts/generate-openapi.js` in `apps/backend`) and the frontend's `shared/types/api.generated.ts` (`npm run typegen`), and commit both. The `contracts` CI job fails when either is stale, and the deploy depends on it.
- **Startup is checked only by booting the images**: lint, tests and `nest build` never start the app. `images-check` (pull requests) and `images` (`main`) start the production images against a migrated PostgreSQL; run `scripts/ci/boot-check.sh` from the repo root for a change that could affect startup.

## Frontend architecture

How the frontend is built: `docs/frontend.md`. The rules:

- Pages live under `apps/frontend/app/[locale]/(chrome)/(public)/` (the site pages `about`, `architecture`, `docs`, `product` beside it in `(chrome)/`, the map in `(fullscreen)/map`); feature logic under `apps/frontend/features/<feature>/`, shared UI under `apps/frontend/shared/`.
- **Interactive shared primitives wrap react-aria-components.** React Aria owns behaviour, focus and ARIA; the wrapper owns the look and a narrow prop API, takes React Aria's names (its components imported as `Aria*`), and takes its copy as props, never through a translation hook. Where React Aria ships a primitive, wrap it rather than hand-rolling one. Two traps: a `"use client"` primitive turns every helper it exports into a client reference, so variant functions a server component calls live in a plain `*Styles.ts` (`buttonStyles.ts`, `dropdownStyles.ts`); and popovers portal to `<body>`, which sits under a native `<dialog>`'s top layer, so an overlay that can hold a popup is React Aria's `Modal` (as `BottomSheet` is), never a `<dialog>`.
- **One service module per feature**: `api/x.service.ts` declares each backend endpoint once, over `request` (`shared/api/request.ts`), and both server components and TanStack Query functions call it; a query function passes TanStack's `signal`.
- **Query Options pattern** for client data fetching, beside the service in `api/`: a key factory (`xKeys.ts`), a query options factory (`xQueries.ts`, the single source of query key, fn and cache config) and thin hooks (`useX.ts`, camelCase, enforced by `enforce-file-naming.js`) that components import.
- Cache `staleTime`/`gcTime` follow the categories in `docs/frontend.md`: match a new query to an existing category rather than picking values.
- **`"sideEffects": ["*.css"]`** in `apps/frontend/package.json` asserts that nothing but a stylesheet does work at import time. A new module that does — a polyfill, a registration, anything imported as a bare `import "./x"` — goes into that array, or the bundler drops it.

## Looking up library documentation

Several dependencies sit at or past the model's training cutoff, so recalled APIs are likely to be wrong. Two ways to get real docs, in this order:

**1. First-party `llms.txt`** — authoritative, free, just `WebFetch` it. Each is an index; follow its links to the specific page rather than pulling the multi-MB `llms-full.txt` variant.

- Next 16 App Router (fetch caching, `revalidate`, prerendering vs `force-dynamic`) — `https://nextjs.org/docs/llms.txt`
- Prisma 7.x (client API, `@prisma/adapter-pg`, migrations) — `https://www.prisma.io/docs/llms.txt`, and check `https://www.prisma.io/changelog.md` for breaking changes first, as that index itself instructs
- NestJS 11 — `https://docs.nestjs.com/llms.txt`

**2. Context7** (`/context7:docs <library> <query>`, or its auto-triggering skill) — for the libraries with no `llms.txt`: **next-intl 4.x**, **TanStack Query 5.x**, **MapLibre 6.x**, **Sentry 10.x**, **TypeScript 6.x**.

Don't look up this repo's own conventions — the import rules, the one-service-per-feature layer, the Query Options pattern, and the API conventions are settled here and in `docs/`, not upstream. Upstream docs describe the library, not how this project uses it; when the two disagree, this file wins.

## Data pipeline

Static data (the competition structure, scraped from FFBB) is seeded by the `1_seed_static_data` migration and changes only through `make refresh-static-data`. Dynamic data (matches, stats, shot charts) comes from the Python scheduler in `apps/scheduler`. Both: `docs/data-pipeline.md`.

## Known limitations

Production follows the branch `v0` and staging `main`, so staging does not try a fix to the released site (`docs/operations.md`), simulated match data, one node: intentional, listed in `docs/architecture.md` (*Known limitations*) and argued in `docs/adr/`.
