# CI/CD

> How code moves from a local branch to production: the CI pipeline, the image build and push, and how production deploys them.

---

## Overview

CI/CD is GitHub Actions: `.github/workflows/ci.yml`, plus `audit.yml` for the dependency audit, `image-scan.yml` for the newest images of `main`, `renovate.yml` for the [update report](#update-report) and `ghcr-cleanup.yml` for old ones. Every job runs on self-hosted runners (see [Runners](#runners)). `ci.yml` runs on every pull request and every push to `main` or `v0`, and can be started by hand (`workflow_dispatch`). On those two branches it builds the production images, starts them, and pushes them to the GitHub Container Registry (GHCR). Each cluster's Argo CD Image Updater takes them from there: staging `main`'s, production those tagged `prod-<sha>`.

`v0` takes fixes to the released site and nothing else. Its images are tagged `v0-<sha>`, which no cluster takes: [`operations.md`](./operations.md) says how to send one to production.

`main` holds the next version and `v0` the released site. A push to `main` that passes CI goes to staging and no further: promotion is off ([`promote`](#promote)). Production follows `v0`, its manifests at once and its images by hand.

A ruleset on `main`, and the same one on `v0`, refuses direct pushes, force-pushes and deletion: every change arrives through a pull request. It also requires one check, [`gate`](#gate), from the GitHub Actions app, to pass on the pull request's latest commit, which does not have to be up to date with `main`. The rulesets name it by job `name:`: renaming `gate` blocks every merge until they are updated, and any other job can be renamed as long as `gate` still needs it.

---

## Pipeline structure

`ci.yml` has thirteen jobs:

```
backend ─────────┐
frontend ────────┤
images-check ────┤                (everything but main and v0)
images ──────────┼── gate          (main and v0)
contracts ───────┤
infra ───────────┤
scheduler ───────┤
web ─────────────┤
api ─────────────┤
engine ──────────┤
sonarcloud ──────┘

images ──────────── promote           (main)
```

Jobs run in parallel, as many at once as there are runners, except `images`: on `main` and `v0` it waits for `backend`, `frontend`, `web`, `api`, `engine`, `contracts`, `infra` and `scheduler`, since pushing an image of `main` deploys it. `gate` lists in `needs:` every job that can stop a merge or a release. `sonarcloud` is one, but `images` does not wait for it: an open finding turns `main` red without holding staging back. Advisory steps inside a job (squawk, knip and jscpd) are `continue-on-error`.

Actions are pinned by commit SHA, with the version in a comment. Nothing updates them automatically: Dependabot runs on `ubuntu-latest`, which this repository does not use (see [Runners](#runners)), so it has no configuration here. The [update report](#update-report) lists the new versions. Bump the SHA and the comment by hand. `npm-audit` still reports vulnerable npm packages.

A new commit on a pull request cancels the run in progress. Runs on `main` and `v0` are never cancelled while running, since that could push some of a commit's images and not the others. GitHub keeps one run waiting per group, so when several merges land during a run, the latest one replaces the others in the queue and carries their commits.

The Node jobs use the composite action `.github/actions/setup-app`, which installs the Node version of `.nvmrc` and runs `npm ci --prefer-offline` in the given directory. It has no `cache:`, because each runner's own `~/.npm` persists between jobs.

---

## CI jobs

### backend

One `npm ci`, then every backend check. A step that fails does not stop the next ones, so one run shows every problem, and the job fails if any step did.

- **Lint**: `prisma generate`, then `npm run lint`, and `npm run format:check`. The generate step is not optional: the ESLint config is type-aware, the generated client is gitignored and Prisma 7 no longer creates it on install, so without it the whole Prisma surface types as `any` and rules like `no-floating-promises` go quiet on exactly the calls that matter. Lint runs before the steps that write `coverage/` and `dist/`.
- **Typecheck**: `npm run typecheck`, `tsc --noEmit` over the whole project, specs included.
- **Unit tests**: `npm test -- --coverage --coverageReporters=lcov`. They include property tests with fast-check (`*.properties.spec.ts`), which check what must hold on any input, such as the standings handing out 3 points a match and not depending on the order of the matches. A failure prints the smallest counterexample fast-check found and the seed that replays it.
- **Build**: `npm run build`: `nest build`, `tsc-alias` to rewrite the path aliases in `dist/`, then `clean:specs` to delete the compiled specs.

`test`, `test:integration` and `build` each begin with `prisma generate` too, so each also works run alone; the repeats cost a second or two each.
- **Integration tests**: see [below](#backend-integration-tests).

### frontend

Built like `backend`: one `npm ci`, then `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run check:messages` (the `en`/`fr` message catalogues agree) and `npm run test -- --coverage` (Vitest), each run even if an earlier one failed.

Mutation testing (`npm run mutate -- --mutate <files>`, Stryker) is deliberately not a job: it reruns the tests once per deliberate change, which is minutes for a few files and far longer for the whole frontend, and its survivors need a person to sort the ones a visitor would notice from styling and equivalent changes. Its score is never a target. How to run and triage it: `.claude/skills/mutation-check`.

### web

The next version of the site, empty for now: lint, format, types, unit tests and `next build`, each run even if an earlier one failed. The build has no API to call and no Sentry token.

### api

The next version of the API, empty for now: lint, format, types, tests and `nest build`, each run even if an earlier one failed. The tests go through HTTP with the database down, and check that nothing about a visitor reaches the logs or Sentry.

### engine

The next version of the engine, empty for now, on Python 3.14 with `requirements-dev.txt`: ruff, import-linter (`apps/engine/.importlinter`: `season` and `match` share only `shared`) and pytest, each run even if an earlier one failed. The tests start the two commands as the image does, against a Sentry of their own, and read everything it receives.

### scheduler

The scheduler's pytest suite, on Python 3.14 (the version of the scheduler image's base) with `requirements-dev.txt`. It includes property tests (`tests/test_properties.py`, Hypothesis): every pair of a pool meets twice, once at each home, and on any simulation seed the score is the sum of the players' points, no stat line contradicts itself and five players a side are on court from tip-off to the final buzzer. Hypothesis draws new inputs on every run and keeps no example database. A failure prints the `@reproduce_failure` line that replays it, and is a defect, never a flake to rerun. Then ruff (`apps/scheduler/ruff.toml`: pyflakes, complexity, import order, pyupgrade, bugbear and pycodestyle warnings), which fails the job on any finding. It runs even when a test fails.

### contracts

The checks that span the applications, in one job with all three installs and the full git history. As in `backend`, a step that fails does not stop the next ones.

#### What the files must agree on

`scripts/ci/contracts.py`, one function per rule: a package that `web` and `api` both name has one version, Node is `.nvmrc`'s everywhere, every image carries its digest, every service of the local stack has `init: true` and a share of its 6 processors, the engine's packages are pinned with `==`, no workflow names k6, a merged migration of `apps/api` is never edited (pull requests only), and the links, paths and `make` targets that the documents name exist. It runs locally in a second: `python3 scripts/ci/contracts.py`.

The rules on Node and images leave out the old site's Dockerfiles, which follow their tags. A document may name a file before it exists only if `PLANNED` lists it, and that entry fails once the file is there. The PostgreSQL that CI starts is named once, in `scripts/ci/.postgres-image`.

Its tests, and those of the scripts below, plant each mistake and run first: `python3 -m unittest discover -s scripts/ci`.

#### Secrets

Pull requests only: `scripts/ci/secret-scan.sh`, gitleaks over each commit, so that a secret taken out by a later commit is still found. It never prints the value. Sealed values are let through. A real one is revoked before anything else, since the repository is public.

#### Advisories

`scripts/ci/audit.sh` fails on a known advisory in what V1 ships: high or critical for `web` and `api` (`npm audit --omit=dev`), any for the engine (`pip-audit`, which gives no level). It runs on `main` too, before the images are pushed, and in `audit.yml` every Monday. An advisory published today can therefore stop an unrelated change: the update comes first. A registry that does not answer fails the step as well: run the job again.

#### OpenAPI drift

Builds the backend, regenerates `docs/openapi.json`, regenerates the frontend's `shared/types/api.generated.ts` from it, and fails if either differs from the commit. A DTO change cannot reach production without its regenerated contract.

#### Palette drift

`npm run palette`, in `apps/frontend`, solves the colour roles again from `styles/tones.json`, the surface colours of `styles/globals.css` and the installed `@radix-ui/colors`, and the job fails if `styles/roles.css` differs from the commit. The contrast spec cannot catch this: it checks the committed `roles.css`, which stays readable when it is stale.

#### Barrels drift

`npm run barrels`, in `apps/backend`, regenerates the backend's `common/` barrels (the frontend has none) and the job fails on any difference, after a `git add -A` so a barrel that should exist but was never committed counts as drift.

#### Migration immutability

For the old site's migrations. On pull requests, fails when the pull request modifies or deletes a file under `apps/backend/prisma/migrations/` (additions are unrestricted), because `prisma migrate deploy` would silently ignore the edit everywhere it already ran ([`data-model.md`](./data-model.md)). A title containing `[refresh-static-data]` lets the sanctioned `make refresh-static-data` rewrite through, with a warning that the description must carry the catch-up SQL — see [`data-pipeline.md`](./data-pipeline.md). Elsewhere the step is skipped, not the job, because `gate` does not accept a skipped job.

#### Squawk

Pull requests only. Lints the `migration.sql` files the pull request adds for statements that lock or break a running database (a constraint without `NOT VALID`, a dropped column), using `.squawk.toml`. Already-applied migrations are not linted: they cannot change. Advisory, because a finding can be the right trade on a small table.

#### Dependency rules

Runs `npm run quality:deps` from the repo root: dependency-cruiser (`.dependency-cruiser.cjs`) over each application, failing on a cycle, on a frontend feature importing one on its own [feature layer](./frontend-conventions.md#feature-layers) or above, on a feature folder with no layer, on `shared/` importing a feature, on `shared/utils` importing `shared/components`, or on `common` importing `modules`. Type-only imports count. Needs only the root install.

### infra

`scripts/ci/lint-infra.sh`, which runs locally too, from the repo root: actionlint and zizmor over the workflows, shellcheck over every `.sh` file. The three images are pinned by digest and run without a network. After them, each infrastructure tool runs in the image its wrapper uses locally: Terraform `fmt` and `validate` on every stack (`infra/terraform/`, no backend, no credentials); `ansible-lint` and `--syntax-check` on every playbook (`infra/ansible/`, built with a network, linted without); kubeconform on the Kubernetes manifests (`infra/k8s/`, with a network for the schemas). None of them reaches a server or a cluster. zizmor blocks on medium and above; a finding accepted on purpose gets a `# zizmor: ignore[rule]` comment saying why. Every checkout sets `persist-credentials: false`, which zizmor requires, so the job's token is not left in `.git/config`.

### npm-audit

The one job of `audit.yml`. Runs `npm audit --json` against every npm lockfile — the root, `apps/backend`, `apps/frontend`, `apps/web` and `apps/api` — without `npm ci`, since `npm audit` resolves against the lockfile and the registry. Writes the counts to the run summary and **fails only on a `critical` advisory**, or when a report cannot be parsed (a network failure must not read as "clean"). High and moderate advisories are common in transitive devDependencies and mostly unreachable here; failing on them would turn the job permanently red.

It cannot hold a release: `gate` is in the other workflow. It reads development dependencies too, whose fresh advisories would stop unrelated work; what V1 ships is held by [`contracts`](#advisories).

It runs on pull requests and on Mondays at 07:00 UTC, because a newly published advisory needs no push to become true. It is a separate workflow so that the schedule does not start every job of `ci.yml`.

### Backend integration tests

The last steps of `backend` run the suites under `apps/backend/test/integration` against a `postgres:18.7` container, the version production runs, started in the runner's network namespace (see [Runners](#runners)). `prisma migrate deploy` builds the schema from the migrations, so the CHECK constraints and indexes under test are the ones production runs. The unit run excludes these suites and needs no database.

`match-constraints` and `team-constraints` drive the CHECK constraints and keys with SQL, each test in a transaction it rolls back. The other suites run the services through real Prisma, on fixtures they commit and remove: lists and their filters, name search, pagination order, and the reads of matches, box scores, shot charts, pools and committees. Each suite's header says what it covers. `it.failing` marks known bugs: such a test fails the suite once the behaviour is fixed, so it has to become a plain `it`.

To run them locally, against a throwaway database:

```bash
docker run -d --rm --name integ-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=beyondthearc_test -p 55434:5432 postgres:18.7
cd apps/backend
export DATABASE_URL=postgres://postgres:test@localhost:55434/beyondthearc_test
npx prisma migrate deploy && npm run test:integration
```

The harness refuses a database whose name does not end in `_test`, so a stray `DATABASE_URL` cannot reach the dev or production data.

The same job then runs the scheduler's database tests, `apps/scheduler/tests/db`, on that database: the repositories' SQL against the schema the migrations built, on fixtures each test commits and removes. They read `TEST_DATABASE_URL`, refuse a name not ending in `_test`, and are skipped when it is unset, so the `scheduler` job's plain `pytest` run needs no database. Locally, once the database above is migrated:

```bash
docker run --rm --network host -e TEST_DATABASE_URL=postgres://postgres:test@localhost:55434/beyondthearc_test \
  -v "$PWD/apps/scheduler":/app -w /app -e PYTHONDONTWRITEBYTECODE=1 python:3.14-slim \
  sh -c 'pip install -q -r requirements-dev.txt && python -m pytest tests/db'
```


### images-check, images

Both use the composite action `.github/actions/build-images`: build the production images (`scripts/ci/images.sh`) on the host Docker daemon, whose layer cache outlives the job, scan them with `scripts/ci/trivy-scan.sh` (see [Image scan](#image-scan)), then start them with `scripts/ci/boot-check.sh`. That script migrates a throwaway `postgres:18.7`, imports the scheduler's entry point, starts the backend and requests `/api/health/live` and `/api/leagues`, then starts the frontend against it and requests two pages, then starts `web` and requests its two. `api` starts on an empty PostgreSQL of its own, must be ready, then must say it is not once that database stops. `engine` runs `season` to its end, then `match`, which must answer `/health` and `/metrics` and stop when asked. A container that exits or doesn't answer within 60 s fails the job, which prints its logs. To run it locally, from the repo root: `scripts/ci/boot-check.sh`.

Then the action runs the end-to-end journeys (`E2E=1`). Before the backend starts, so that no cache keeps an empty answer, `python -m scripts.e2e_seed` in the scheduler image sets up one league's season, Corse with 15 clubs, and has the live engine tick until nothing more tips off: every match more than three hours past is played whole, one inside that window is played up to now and left live. The scheduler would set up all 13 leagues. Once both containers answer, Playwright runs `e2e/` in its own image on the same network, against the production frontend, for desktop and mobile viewports. Every test fails on an uncaught exception in the page or a 5xx response. The frontend's browser bundle calls the API at the URL it was built with, which the network cannot reach (a placeholder here, production's on `main`), so the tests answer those requests from the backend under test. Runs never retry: a test that fails once has a defect to find, in the app or in the test. Locally, from the repo root: `E2E=1 scripts/ci/boot-check.sh`. Against the local stack (`make up`), V1's journeys only: `make e2e`. The `verify` skill (`.claude/skills/verify/`) covers when to use which, and how to check a change's own effect. V1's journeys (`e2e/v1`) follow, through a Traefik that reads its cluster's own headers file (`infra/k8s/v1/base/security-headers.yaml`), so a header lost or a content policy that blocks the site's own scripts or error reports fails the pull request.

When a pull request adds a migration, `images-check` then runs `scripts/ci/previous-release-check.sh`, because a deploy migrates while the previous release still serves and a rollback runs it on the new schema. It takes the release `main` published last, or on a pull request to `v0` the images of `v0`'s last commit, sets up its schema and a season of data, applies the pull request's migrations over them, and starts the previous backend and scheduler on the result. Every GET endpoint of the previous release must answer, once bare and once per query parameter, and its scheduler must generate five matches. It takes about a minute. It sees errors, not wrong answers: a column whose meaning changes passes. Nor does it see a migration that locks a production-sized table; Squawk looks for those. Locally, from the repo root, with the migrate image built: `scripts/ci/previous-release-check.sh <image>`.

They are the only jobs that run what ships. Every other job has dev dependencies installed and none starts an application, so they miss a crash at startup, a package missing from the production dependencies and a file the `prod` stage strips by hand.

A run has exactly one of the two:

- **`images-check`**, everywhere but `main` and `v0`, has no secret and no write access, and removes its images. It builds the frontend with placeholder URLs. A BuildKit secret is not part of the cache key, so with the same build args `main` would reuse a frontend built by a pull request, whose source maps never reached Sentry.
- **`images`**, on `main` and `v0`, runs in the `build` environment, which accepts those two branches only, and fails if `SENTRY_AUTH_TOKEN` is not set there. It starts once the other required jobs have passed, and is skipped, which fails `gate`, if one has not: nothing is published, production keeps its version, and re-running the failed jobs publishes the images if they pass. It pushes each image as `:<commit sha>`, or `:v0-<commit sha>` on `v0`, once they all started, checks that the digest in the registry is the one that was started, and on `main` moves each image's `latest` tag to that digest. Whatever the tag, the images name the plain commit as theirs (`/version.json`, Sentry's release). `deployment: false` keeps it out of the deployments list; the environment's branch restriction still applies.

The images are `backend` (`prod` target of `docker/backend/Dockerfile`), `backend-migrate` (`migrate` target of the same file, sharing its cached layers), `scheduler` (`docker/scheduler/Dockerfile`) and `frontend` (`prod` target, with `NEXT_PUBLIC_API_URL` and `FRONTEND_URL` as build args and `SENTRY_AUTH_TOKEN` as a BuildKit secret, never a build arg, which would persist in the pushed image config).

`web`, `api` and `engine` (`docker/web/Dockerfile`, `docker/api/Dockerfile`, `docker/engine/Dockerfile`) are built, scanned, started and pushed with them, and staging runs them. `web` takes the same secret, and its `GIT_SHA` build arg, which Sentry's reports name, gives each commit its own build in the layer cache. A failed upload fails its build: the cache would otherwise keep a build whose errors Sentry cannot read.

The first push of a new image is refused (`denied`) once it has created the package, empty: rerun the failed job.

### Measurements

Read in the job log. The quality step of `contracts` runs `npm run quality` from the repo root: knip (unused files, exports, dependencies; `knip.json` in each application) and jscpd (`.jscpd.json`). Findings fail neither. The one exception is duplication above jscpd's 3% threshold, which `continue-on-error` keeps from failing the job, as it does a tool that crashes. To make one of them blocking, remove `--no-exit-code` (knip) and the step's `continue-on-error`.

### Image scan

`scripts/ci/trivy-scan.sh` scans an image's OS packages and its npm or Python ones with Trivy, pinned by digest, and fails on a **critical vulnerability that has a fix**. High ones, and critical ones without a fix, are counted in the log and the run summary. It runs in `images-check` and `images`, so a vulnerable image is never pushed, and on Mondays at 07:30 UTC in `image-scan.yml`, over the `latest` images, which staging runs. Production's are not: they are scanned once, when CI builds them. That workflow also scans the third-party images of `docker/docker-compose.yml` and of `infra/k8s/observability`, report only, since their fix is a version bump.

`npm audit` reads the lockfiles, development dependencies included; this reads what ships, the base image included.

A vulnerability published this morning can block an unrelated deploy. To accept one for a time, add it to `.trivyignore.yaml` with a reason and an `expired_at` date, after which it blocks again. If the vulnerability database cannot be updated, the scan uses the runner's last copy and says so; with no copy, it fails.

### Update report

On Mondays at 08:00 UTC, `renovate.yml` runs `scripts/ci/renovate-report.sh` and writes the available updates to the run summary. It opens no pull request and no issue. `renovate.json` holds the rules: what is grouped, a 7-day wait except for a vulnerability fix, major versions listed apart, and the PostgreSQL, Node and Python versions it does not go beyond. It reads the images of `infra/k8s/observability` too. A custom rule covers the images pinned in `scripts/ci`, another the PostgreSQL version named outside Compose.

Renovate, pinned by digest, gets a copy of the tracked files, no Docker socket, and the job's token, which can only read. It uses it to read the tags of public actions. A dependency that could not be looked up fails the job, so a missing line means up to date.

It has no write token: the ruleset requires no approval, so a token that can write code and workflows could merge and deploy, and the runners are persistent and hold the Docker socket.

### The lint baseline

`no-unnecessary-condition`, `max-lines-per-function` (80), `max-params` (4), `max-depth` (3) and `no-nested-conditional` are `error` in both ESLint configs, for application code; the backend adds cyclomatic `complexity` (10), and both enforce `sonarjs/cognitive-complexity` (15), the measure SonarCloud reports. The violations that predate them are recorded in `eslint-suppressions.json` in each application, as a count per file and rule, and ESLint reads that file by default, so the lint jobs need no flag. The file is written by ESLint and ignored by Prettier.

- **More violations than the count**, in a listed file or a new one, fail lint and report every occurrence in that file for that rule.
- **Fewer violations than the count** make lint exit 2, until `npm run lint:prune` lowers the count and the file is committed. The baseline can only shrink.
- **Renaming a listed file** moves it out of the baseline: its violations are reported under the new path. Fix them, or record them again with `npx eslint <path> --suppress-rule <rule>` from the application directory. `lint:prune` then drops the entry for the old path, which lint does not report on its own.

Lint output no longer shows baselined violations. `eslint-suppressions.json` is where to read them.

`next build` does not read that file, so `next.config.js` turns its own ESLint pass off with `eslint.ignoreDuringBuilds`. It still type-checks. Linting belongs to `frontend`, which `gate` waits on.

### sonarcloud

`SonarSource/sonarqube-scan-action` with full git history (`fetch-depth: 0`), over `apps/web`, `apps/api` and `apps/engine` (`sonar-project.properties`; the project is `gurvan-le-pape_beyond-the-arc`). Then `scripts/ci/sonar-findings.sh` waits for Sonar's task to end and fails on an open finding or a hotspot nobody reviewed: one the pull request adds, or any on `main`. Sonar's own verdict is not used: on the free plan its conditions cannot be changed, and it asks for 80% coverage of new lines, which this repository does not require.

Only the scan step may fail without failing the job. When Sonar gives no analysis, the job is green, so that an outage elsewhere does not stop everything, and warns `Findings NOT CHECKED`. That is not a clean result: nothing is merged on it. Run the job again. Only `No open Sonar finding.` is clean.

### promote

On `main`, once `images` has pushed: `scripts/ci/staging-check.sh` waits until staging serves the commit, both on `/api/health/live` and on `/version.json`, for at most 20 minutes, and runs V1's end-to-end journeys (`e2e/v1`) against `staging.beyondthearc.app`. When they pass, the job adds the tag `prod-<commit sha>` to the same images, by digest. This is the promotion of [ADR 0007](./adr/0007-staging-ahead-of-production.md). It runs only while the repository variable `PROMOTION_ENABLED` is `true`. It is `false` while `main` holds the next version: production receives nothing from `main`.

- **Access.** Staging is behind Cloudflare Access: the job enters with the service token `bta-staging-ci`, from the `staging` environment, which accepts `main` only. The journeys send it to staging's own origin and nowhere else, and record no trace, since a trace holds the request headers.
- **The rate limit.** Cloudflare blocks an address past 30 player and match pages in 10 seconds, on staging too: on the Free plan that rule takes no hostname. The journeys drop Next's link prefetches there: with them, the old site's journeys asked for 82 such pages in a run, and for 8 without.
- **What it does not see.** The engine names its commit on `/health`, inside the cluster only, so nothing checks that staging's is the new one; Argo CD moves it in the same sync.
- **It is not in `gate`**, which a merge waits on. A failed run leaves production on its version, and the next commit's promotion carries both.

**Promoting a commit of `main` by hand**, only while promotion is on, when staging is down or a journey fails for a reason that is not the commit's: production deploys the commit within minutes of its tag. Log in to GHCR with a token that has `write:packages`, then, from the repo root:

```bash
sha=<commit sha on main>
for n in $(scripts/ci/images.sh); do
  image=ghcr.io/gurvan-le-pape/beyond-the-arc/$n
  docker buildx imagetools create --tag "$image:prod-$sha" "$image:$sha"
done
```

### gate

Succeeds only if every job in its `needs:` ended in `success`; a failure, a cancellation or a skip fails it. The one exception is the images job the event does not run, which must be skipped: `images` outside `main` and `v0`, `images-check` on them. It runs with `if: always()`: without it, a failed job would leave `gate` skipped, and GitHub counts a skipped required check as passed. A job absent from its `needs:` blocks nothing.

---

## Deploys

CI's part ends when `images` pushes a commit's images to GHCR, tagged with its SHA, after scanning and starting them. The clusters pull from there ([ADR 0002](./adr/0002-gitops-deploys.md)), staging as soon as they are pushed, production once they have a `prod-<sha>` tag, added by [`promote`](#promote) or by hand:

1. **Argo CD Image Updater** checks GHCR every two minutes, picks the most recently built of the tags its cluster takes (`imageUpdater.allowTags`: a commit's SHA on staging, `prod-<sha>` on production), and writes the images into the Application that runs them, `v1` on staging, `app` on production.
2. **Argo CD syncs it**: the `migrate` Job first, as a PreSync hook (a failed migration stops the sync with the running pods untouched), then a rolling update of the backend and the frontend, each new pod ready before the old one stops. The scheduler is recreated instead: its old pod stops before the new one starts, so two never run side by side.

CI holds no credential to the cluster and no route to it. From merge to new pods on staging: the CI run, then up to two minutes, then the rollout. Production repeats those last two, the migration before the rollout, once its images are tagged. `argocd app get v1`, or `app`, shows the commit deployed. Details in `infra/k8s/README.md`, *Application*.

"Most recently built" is each image's creation time, which `.github/actions/build-images` sets to the commit's timestamp in a second build that adds only a label on top of the cached image: the layers, and their cache, do not depend on the date. So re-running an older commit's pipeline deploys nothing.

**Rolling back** is a revert: a new commit, new images, deployed like any other. On production it is merged on `v0` and promoted by hand. GHCR keeps the images of the newest 30 commits of `main`, of the newest 10 promoted (`prod-<sha>`), and those the overlays in `infra/k8s/app/` pin; `ghcr-cleanup.yml` deletes the rest on Sundays, at most 150 versions per package and run, while `GHCR_CLEANUP_ENABLED` is `true`. It never deletes an image tagged `v0-<sha>`. `scripts/ci/test_ghcr_cleanup.py` tests what it keeps, before each run.

One thing a rollback does not undo: **database migrations.** `prisma migrate deploy` only moves forward. Rolling the code back past a migration runs the old code against the new schema; a migration that drops or renames something the old code reads needs its own revert migration, shipped forward. And since the old pods keep serving while the migration runs, every migration must leave a schema the running code still works with.

---

## Secrets and variables

The `build` environment accepts jobs from `main` and `v0` only, and its secrets reach only the `images` job, which holds no server or cluster credential.

| `build` secret or variable | Purpose |
| --- | --- |
| `SENTRY_AUTH_TOKEN` (secret) | Source map upload, passed as a BuildKit secret |
| `NEXT_PUBLIC_API_URL`, `FRONTEND_URL` (variables) | Frontend build args; public, since the site serves them. `NEXT_PUBLIC_API_URL` is the relative `/api`, so the image calls the API on whichever host serves it. The job fails if either is empty |

The `staging` environment, which also accepts `main` only, is the `promote` job's.

| `staging` secret | Purpose |
| --- | --- |
| `STAGING_ACCESS_CLIENT_ID`, `STAGING_ACCESS_CLIENT_SECRET` | The Cloudflare Access service token `bta-staging-ci`, which opens staging and nothing else. **Expires on 2027-12-22** |

The rest are the repository's (Secrets and variables → Actions). `SONAR_TOKEN` is among them because pull requests use it. A secret of the same name on the repository is readable from any of its branches: the environment's take precedence in its job but do not hide it.

| Repository secret | Purpose |
| --- | --- |
| `SONAR_TOKEN` | SonarCloud |

| Repository variable | Purpose |
| --- | --- |
| `SONAR_ENABLED` | read on `v0` only, where `sonarcloud` is skipped unless it is `true` |
| `GHCR_CLEANUP_ENABLED` | `ghcr-cleanup.yml` only reports unless it is `true` |
| `PROMOTION_ENABLED` | `promote` is skipped, and production receives nothing from `main`, unless it is `true` |

---

## Runners

Four containers, `wsl-1` to `wsl-4`, on the developer's machine, selected with `runs-on: [self-hosted, wsl]`. Their Compose project is `~/github-runner/` in WSL, outside the repository: GitHub's `actions-runner` image plus `dirmngr`, which the SonarQube scan action needs to verify the scanner's signature.

- **Start them with `./start.sh`**, never a bare `docker compose up`: it fetches the registration token and passes the Docker socket's group. A runner registers on its first start only; the registration lives in its `/home/runner` volume.
- **Each takes one job at a time.** A job queued while WSL is down waits up to 24 hours, `audit.yml`'s Monday run included.
- **They persist between jobs.** The npm, Node and Python caches stay warm, and a secret written under the home directory would outlive its job, so a job writes its credentials under `$RUNNER_TEMP`, which is emptied after each job.
- **They mount the host Docker socket,** which is root-equivalent on that machine. Workflows from outside contributors' forks need approval before they run, and the default `GITHUB_TOKEN` is read-only. Never approve a fork's run without reading its changes.
- **`services:` does not work on them.** A service's port is published on the Docker host, which is not a containerised runner's localhost. `backend` starts PostgreSQL in the runner's own network namespace instead.
- **No job may use `ubuntu-latest`.** GitHub-hosted runners are not used. `.github/actionlint.yaml` declares the `wsl` label.
- **`bta-lab` is not one of them.** It is the k3s lab's runner scale set (Actions Runner Controller, `infra/k8s/README.md`): ephemeral pods, no Docker socket. Only `lab-runner.yml` targets it, run by hand; no CI job does.

---

## Known limitations

**The database image is not pushed to the registry.** It is the official `postgres` image, pulled from Docker Hub by the Compose file, so it needs no build step here. The others (`scripts/ci/images.sh`) are all published, and pinned once a cluster runs them.

**Readiness, not automatic rollback.** A new pod that never becomes ready stops its rolling update, and the old pods keep serving, so a broken image does not take the site down. But nothing reverts it: the Application stays degraded until a fix or a revert is merged (and promoted, on production), and CI's run is green regardless, since it ended at the push.

**A pull request does not build the frontend with production build args.** `images-check` uses placeholder URLs, so a failure caused by the real ones surfaces in `images`, on `main`, before anything is deployed.

**A `high` advisory in a development dependency stops nothing.** `npm-audit` fails only on `critical`, and it cannot gate a deploy at all. High-severity advisories, most of them in transitive devDependencies, are printed in the log of every run and nothing forces them to be addressed — the accepted cost of not blocking unrelated deploys on them.
