# CI/CD

> How code moves from a local branch to production: the CI pipeline, the image build and push, and how production deploys them.

---

## Overview

CI/CD is GitHub Actions: `.github/workflows/ci.yml`, plus `audit.yml` for the dependency audit, `image-scan.yml` for the images staging and production run, `renovate.yml` for the [update report](#update-report) and `ghcr-cleanup.yml` for old ones. Every job runs on self-hosted runners (see [Runners](#runners)). `ci.yml` runs on every pull request and every push to `main`, and can be started by hand (`workflow_dispatch`). On `main` it builds the production images, starts them, and pushes them to the GitHub Container Registry (GHCR). Each cluster's Argo CD Image Updater takes them from there: staging `main`'s, production those tagged `prod-<sha>`.

`v0` takes fixes to the released site and nothing else, and has a `ci.yml` of its own, described by its own copy of this page. Its images are tagged `v0-<sha>`, which no cluster takes: [`operations.md`](./operations.md) says how to send one to production.

`main` holds the next version and `v0` the released site. A push to `main` that passes CI goes to staging and no further: promotion is off ([`promote`](#promote)). Production follows `v0`, its manifests at once and its images by hand.

A ruleset on `main`, and the same one on `v0`, refuses direct pushes, force-pushes and deletion: every change arrives through a pull request. It also requires one check, [`gate`](#gate), from the GitHub Actions app, to pass on the pull request's latest commit, which does not have to be up to date with `main`. The rulesets name it by job `name:`: renaming `gate` blocks every merge until they are updated, and any other job can be renamed as long as `gate` still needs it.

---

## Pipeline structure

`ci.yml` has nine jobs:

```
web ─────────────┐
api ─────────────┤
engine ──────────┤
contracts ───────┼── gate
infra ───────────┤
images-check ────┤                (everything but main)
images ──────────┤                (main)
sonarcloud ──────┘

images ──────────── promote       (main)
```

Jobs run in parallel, as many at once as there are runners, except two. On `main`, `images` waits for `web`, `api`, `engine`, `contracts` and `infra`, since pushing an image of `main` deploys it. `gate` lists in `needs:` every job that can stop a merge or a release. `sonarcloud` is one, and waits for `api` and `engine`, whose coverage it reads, but `images` does not wait for it: an open finding turns `main` red without holding staging back.

Actions are pinned by commit SHA, with the version in a comment. Nothing updates them automatically: Dependabot runs on `ubuntu-latest`, which this repository does not use (see [Runners](#runners)), so it has no configuration here. The [update report](#update-report) lists the new versions. Bump the SHA and the comment by hand. `npm-audit` still reports vulnerable npm packages.

A new commit on a pull request cancels the run in progress. Runs on `main` are never cancelled while running, since that could push some of a commit's images and not the others. GitHub keeps one run waiting per group, so when several merges land during a run, the latest one replaces the others in the queue and carries their commits.

The Node jobs use the composite action `.github/actions/setup-app`, which installs the Node version of `.nvmrc` and runs `npm ci --prefer-offline` in the given directory. It has no `cache:`, because each runner's own `~/.npm` persists between jobs.

---

## CI jobs

### web

One `npm ci`, then lint, format, types, unit tests and `next build`. A step that fails does not stop the next ones, so one run shows every problem, and the job fails if any step did. The build has no API to call and no Sentry token.

### api

The same steps, with `nest build`. The tests go through HTTP with the database down, and check that nothing about a visitor reaches the logs or Sentry.

Then what needs a PostgreSQL, on one of the job's own: the [migrations](#migrations), and the tests of `apps/api/test/database`. There each table is offered the rows it must refuse, and the test names the rule that refused each one: a rule without such a row fails, since Prisma would not notice it missing. Locally, against the local stack: `make check-database`.

#### Migrations

The SQL comes first, written by hand, and Prisma's schema file is read back from it, never the reverse: Prisma can write neither a CHECK nor a generated column.

1. `make migration NAME=add_clubs` makes `apps/api/prisma/migrations/<date>_add_clubs/migration.sql`. Every CHECK gets a name that says its rule: a refused row is known by that name alone.
2. `make migration` applies every migration to an empty database, made for this and dropped after, then updates `apps/api/prisma/schema.prisma` with `prisma db pull` and requires `prisma migrate diff` to find nothing. The data of the local stack is not touched.
3. A new table gets its rights in `apps/api/prisma/rights.sql`, and its line in `apps/api/test/database/rights.spec.ts`: without them it is closed to the API and the engine, and that test fails.
4. `make up` applies it to the local stack.

Both refuse a `DATABASE_URL` whose host is not `localhost` or the Compose service `database`. CI runs the second with `scripts/migration.sh --check`, where a schema file that differs fails instead of being updated. It also refuses a CHECK left with the name PostgreSQL gives, and what squawk calls unsafe on a table in use: an index built without `CONCURRENTLY`, a rule added without `NOT VALID`, a column dropped or renamed, no `lock_timeout`. When squawk is wrong about one statement, `-- squawk-ignore <rule>` above it, with the reason; `-- squawk-ignore-file <rule>` when it is wrong about the whole file.

- **A file is not a transaction.** Prisma runs each statement on its own, so one that fails leaves the ones before it applied. `BEGIN` and `COMMIT`, which a new file already has, make it whole. `CREATE INDEX CONCURRENTLY` goes outside them.
- **An applied migration is never read again.** Edited before it is merged, it must be applied anew: `prisma migrate reset`, on the local database only. Edited after, `contracts` refuses it.
- **`ADD CONSTRAINT … NOT NULL … NOT VALID` makes the whole file one transaction,** which keeps its locks to the end. On a table that holds data, add a rule in one migration and validate it in the next.

**The rights are not in the migrations,** which are applied once: a dump restored without its rights would leave none to give them back. `rights.sql` says all that `bta_api` and `bta_engine` may do, and the `migrate` image applies it at each run (`apps/api/prisma/deploy.sh`). A right taken out of it is taken back at the next deploy, while the previous release still runs: the same two releases as for a column. Two moments to know:

- A migration that drops and makes again a table in use gives its rights itself, in its own transaction: `rights.sql` only comes after the last one.
- Going back to a release that does not know a table closes it, a few seconds before the programs that read it are replaced.

### engine

On Python 3.14 with `requirements-dev.txt`: ruff, import-linter (`apps/engine/.importlinter`: `season` and `match` share only `shared`, and `match` reaches the database through its lock) and pytest, each run even if an earlier one failed. The tests start the two commands as the image does, against a Sentry of their own, and read everything it receives. Those of `tests/db` need a PostgreSQL, one of the job's own as in `api`; locally, `make check-database` runs them against the local stack's.

### contracts

The checks that no application's own job can make, with the full git history. As in `web`, a step that fails does not stop the next ones.

#### What the files must agree on

`scripts/ci/contracts.py`, one function per rule: a package that `web` and `api` both name has one version, Node is `.nvmrc`'s everywhere, every image carries its digest, every service of the local stack has `init: true` and a share of its 6 processors, every job of `ci.yml` first checks the limits of its runner, the engine's packages are pinned with `==`, no workflow names k6, no CronJob of `infra/k8s` names the engine's `season`, every alert rule links to a heading of `docs/operations.md`, a merged migration of `apps/api` is never edited (pull requests only), and the links, paths and `make` targets that the documents name exist. It runs locally in a second: `python3 scripts/ci/contracts.py`.

A document may name a file before it exists only if `PLANNED` lists it, and that entry fails once the file is there. The PostgreSQL that CI starts is named once, in `scripts/ci/.postgres-image`.

Its tests, and those of the scripts below, plant each mistake and run first: `python3 -m unittest discover -s scripts/ci`.

#### Secrets

Pull requests only: `scripts/ci/secret-scan.sh`, gitleaks over each commit, so that a secret taken out by a later commit is still found. It never prints the value. Sealed values are let through. A real one is revoked before anything else, since the repository is public.

#### Advisories

`scripts/ci/audit.sh` fails on a known advisory in what V1 ships: high or critical for `web`, `api` (`npm audit --omit=dev`) and the Prisma CLI of the `migrate` image, any for the engine (`pip-audit`, which gives no level). It runs on `main` too, before the images are pushed, and in `audit.yml` every Monday. An advisory published today can therefore stop an unrelated change: the update comes first. A registry that does not answer fails the step as well: run the job again. When a package pins one with an advisory, as Prisma does `effect` and `mysql2`, `overrides` in the app's `package.json` names the fixed version; it goes once the package has moved.

### infra

`scripts/ci/lint-infra.sh`, which runs locally too, from the repo root: actionlint and zizmor over the workflows, shellcheck over every `.sh` file. The three images are pinned by digest and run without a network. After them, each infrastructure tool runs in the image its wrapper uses locally: Terraform `fmt` and `validate` on every stack (`infra/terraform/`, no backend, no credentials); `ansible-lint` and `--syntax-check` on every playbook (`infra/ansible/`, built with a network, linted without); kubeconform on the Kubernetes manifests (`infra/k8s/`, with a network for the schemas). None of them reaches a server or a cluster. zizmor blocks on medium and above; a finding accepted on purpose gets a `# zizmor: ignore[rule]` comment saying why. Every checkout sets `persist-credentials: false`, which zizmor requires, so the job's token is not left in `.git/config`.

### npm-audit

The one job of `audit.yml`. Runs `npm audit --json` against the npm lockfiles of `web` and `api`, without `npm ci`, since `npm audit` resolves against the lockfile and the registry. Writes the counts to the run summary and **fails only on a `critical` advisory**, or when a report cannot be parsed (a network failure must not read as "clean"). High and moderate advisories are common in transitive devDependencies and mostly unreachable here; failing on them would turn the job permanently red.

It cannot hold a release: `gate` is in the other workflow. It reads development dependencies too, whose fresh advisories would stop unrelated work; what V1 ships is held by [`contracts`](#advisories).

It runs on pull requests and on Mondays at 07:00 UTC, because a newly published advisory needs no push to become true. It is a separate workflow so that the schedule does not start every job of `ci.yml`.

**The released site too.** A schedule runs on `main` only, while the site people visit is on `v0`. Until the switch, the Monday run also checks out `v0` and reads every npm lockfile it holds, under the same rule, then the requirements its Python image installs, where any advisory fails. A fix goes to `v0`.

### images-check, images

Both use the composite action `.github/actions/build-images`: build the production images (`scripts/ci/images.sh`) on the host Docker daemon, whose layer cache outlives the job, scan them with `scripts/ci/trivy-scan.sh` (see [Image scan](#image-scan)), then start them with `scripts/ci/boot-check.sh`. That script starts `web` and requests its two pages. `migrate` runs on an empty `postgres:18.7`, then `api` starts on it, must be ready, then must say it is not once that database stops. Before `api`, `engine` runs `season` twice for Brittany's four departments, as its own role: it must write the season, then change nothing. The journeys start from that season. `engine` then runs `match`, which must answer `/health` and `/metrics` and stop when asked. A container that exits or doesn't answer within 60 s fails the job, which prints its logs. To run it locally, from the repo root: `scripts/ci/boot-check.sh`.

Then the action runs the end-to-end journeys (`E2E=1`): Playwright runs `e2e/` in its own image, for desktop and mobile viewports, through a Traefik that reads its cluster's own headers file (`infra/k8s/v1/base/security-headers.yaml`), so a header lost or a content policy that blocks the site's own scripts or error reports fails the pull request. Every test fails on an uncaught exception in the page or a 5xx response. Runs never retry: a test that fails once has a defect to find, in the app or in the test. Locally, from the repo root: `E2E=1 scripts/ci/boot-check.sh`. Against the local stack (`make up`): `make e2e`. The `verify` skill (`.claude/skills/verify/`) covers when to use which, and how to check a change's own effect.

On a pull request that adds a migration or changes a right, `images-check` then runs `scripts/ci/previous-release-check.sh`: the newest release of `main`, its API and the engine's `season`, must work on its own schema, then again once the new migrations have run over its data. Each program connects as its own role. It does not see yet what the engine's `match` writes. It requests every address of that release's own OpenAPI document, and fails on one that needs a value until the script knows which to give.

They are the only jobs that run what ships. Every other job has dev dependencies installed and none starts an application, so they miss a crash at startup, a package missing from the production dependencies and a file the image does not copy.

A run has exactly one of the two:

- **`images-check`**, everywhere but `main`, has no secret and no write access, and removes its images.
- **`images`**, on `main`, runs in the `build` environment, which accepts `main` and `v0` only, and fails if `SENTRY_AUTH_TOKEN` is not set there. It starts once the other required jobs have passed, and is skipped, which fails `gate`, if one has not: nothing is published, staging keeps its version, and re-running the failed jobs publishes the images if they pass. It pushes each image as `:<commit sha>` once they all started, checks that the digest in the registry is the one that was started, and moves each image's `latest` tag to that digest. The images name the commit as theirs (`/version.json`, Sentry's release). `deployment: false` keeps it out of the deployments list; the environment's branch restriction still applies.

`migrate`, `web`, `api` and `engine` (one Dockerfile each, under `docker/`) are the images. `migrate` is pushed first, so that no cluster can take new code before its migrations. `web` takes `SENTRY_AUTH_TOKEN` as a BuildKit secret, never a build arg, which would persist in the pushed image. A secret is not part of the layer cache's key, so its `GIT_SHA` build arg, which Sentry's reports name, gives each commit its own build: `main` never reuses a pull request's, whose source maps never reached Sentry. A failed upload fails its build: the cache would otherwise keep a build whose errors Sentry cannot read.

The first push of a new image is refused (`denied`) once it has created the package, empty: rerun the failed job.

### Image scan

`scripts/ci/trivy-scan.sh` scans an image's OS packages and its npm or Python ones with Trivy, pinned by digest, and fails on a **critical vulnerability that has a fix**. High ones, and critical ones without a fix, are counted in the log and the run summary. It runs in `images-check` and `images`, so a vulnerable image is never pushed, and on Mondays at 07:30 UTC in `image-scan.yml`, over the `latest` images, which staging runs, and until the switch over those production runs: the four of `v0`, at the commit `beyondthearc.app/version.json` names, by their `prod-<sha>` tag. That workflow also scans the third-party images of `docker/docker-compose.yml` and of `infra/k8s`, on both branches, report only, since their fix is a version bump.

`npm audit` reads the lockfiles, development dependencies included; this reads what ships, the base image included.

A vulnerability published this morning can block an unrelated deploy. To accept one for a time, add it to `.trivyignore.yaml` with a reason and an `expired_at` date, after which it blocks again. If the vulnerability database cannot be updated, the scan uses the runner's last copy and says so; with no copy, it fails.

### Update report

On Mondays at 08:00 UTC, `renovate.yml` runs `scripts/ci/renovate-report.sh` and writes the available updates to the run summary. It opens no pull request and no issue. `renovate.json` holds the rules: one group for each of `web`, `api` and `engine`, with the packages and base images of that app, one for Node, which every app shares, and others for the tools, a 7-day wait except for a vulnerability fix, major versions listed apart, and the PostgreSQL, Node and Python versions it does not go beyond. It reads the images of `infra/k8s/observability` too. A custom rule covers the images pinned in `scripts/ci`, another the PostgreSQL version named outside Compose. This repository's own images are left out: Argo CD moves them.

Each app has its heading, with what was read of it, even when nothing is to update; an app of which nothing was read fails the job. Security fixes come first: they do not wait. An image is shown with its digest, and a new digest of the same version is an update too. `to check` in the last column means Renovate could not see that the release is 7 days old: it is younger, or its registry gives no date. A package that `web` and `api` both name is listed under both, and moves in both in one pull request, since `contracts` refuses two versions.

Renovate, pinned by digest, gets a copy of the tracked files, no Docker socket, and the job's token, which can only read. It uses it to read the tags of public actions. A dependency that could not be looked up fails the job, so a missing line means up to date. It reads `main` only: an update of the released site is not listed, and a vulnerability there is found by `audit.yml` and `image-scan.yml`, which read `v0` too.

It has no write token: the ruleset requires no approval, so a token that can write code and workflows could merge and deploy, and the runners are persistent and hold the Docker socket.

### sonarcloud

`SonarSource/sonarqube-scan-action` with full git history (`fetch-depth: 0`), over `apps/web`, `apps/api` and `apps/engine` (`sonar-project.properties`; the project is `gurvan-le-pape_beyond-the-arc`). Then `scripts/ci/sonar-findings.sh` waits for Sonar's task to end and fails on an open finding or a hotspot nobody reviewed: one the pull request adds, or any on `main`. Sonar's own verdict is not used: on the free plan its conditions cannot be changed, and it asks for 80% coverage of new lines, which this repository does not require.

**Coverage is measured for `api` and `engine`, never required.** Their jobs hand Sonar the report of their tests, `lcov.info` from Jest and `coverage.xml` from `coverage`, so this job waits for both. A missing report changes the figure and nothing else. The site is left out: it sends none.

Only the scan, and the steps that carry the coverage, may fail without failing a job. When Sonar gives no analysis, the job is green, so that an outage elsewhere does not stop everything, and warns `Findings NOT CHECKED`. That is not a clean result: nothing is merged on it. Run the job again. Only `No open Sonar finding.` is clean.

### promote

On `main`, once `images` has pushed: `scripts/ci/staging-check.sh` waits until staging serves the commit, both on `/api/health/live` and on `/version.json`, for at most 20 minutes, and runs the end-to-end journeys against `staging.beyondthearc.app`. When they pass, the job adds the tag `prod-<commit sha>` to the same images, by digest. This is the promotion of [ADR 0007](./adr/0007-staging-ahead-of-production.md). It runs only while the repository variable `PROMOTION_ENABLED` is `true`. It is `false` while `main` holds the next version: production receives nothing from `main`.

- **Access.** Staging is behind Cloudflare Access: the job enters with the service token `bta-staging-ci`, from the `staging` environment, which accepts `main` only. The journeys send it to staging's own origin and nowhere else, and record no trace, since a trace holds the request headers.
- **The rate limit.** Cloudflare blocks an address past 30 player and match pages in 10 seconds, on staging too: on the Free plan that rule takes no hostname. The journeys drop Next's link prefetches there, since a page of links asks for many such pages at once.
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

Succeeds only if every job in its `needs:` ended in `success`; a failure, a cancellation or a skip fails it. The one exception is the images job the event does not run, which must be skipped: `images` outside `main`, `images-check` on it. It runs with `if: always()`: without it, a failed job would leave `gate` skipped, and GitHub counts a skipped required check as passed. A job absent from its `needs:` blocks nothing.

---

## Deploys

CI's part ends when `images` pushes a commit's images to GHCR, tagged with its SHA, after scanning and starting them. The clusters pull from there ([ADR 0002](./adr/0002-gitops-deploys.md)), staging as soon as they are pushed, production those of `v0`, once they have a `prod-<sha>` tag, added by hand ([`operations.md`](./operations.md)):

1. **Argo CD Image Updater** checks GHCR every two minutes, picks the most recently built of the tags its cluster takes (`imageUpdater.allowTags`: a commit's SHA on staging, `prod-<sha>` on production), and writes the images into the Application that runs them, `v1` on staging.
2. **Argo CD syncs it**: the `migrate` Job before the programs, which stay as they are if it fails (`infra/k8s/README.md`, *Database*). Then a rolling update of `web` and `api`, each new pod ready before the old one stops. `engine` is recreated instead: its old pod stops before the new one starts, so two never run side by side.

CI holds no credential to the cluster and no route to it. From merge to new pods on staging: the CI run, then up to two minutes, then the rollout. `argocd app get v1` shows the commit deployed. Details in `infra/k8s/README.md`, *V1's programs*.

"Most recently built" is each image's creation time, which `.github/actions/build-images` sets to the commit's timestamp in a second build that adds only a label on top of the cached image: the layers, and their cache, do not depend on the date. So re-running an older commit's pipeline deploys nothing.

**Rolling back** is a revert: a new commit, new images, deployed like any other. On production it is merged on `v0` and promoted by hand. Of `migrate`, `web`, `api` and `engine`, GHCR keeps the images of the newest 30 commits of `main`, of the newest 10 promoted (`prod-<sha>`), and those the overlays in `infra/k8s/v1/` pin; `ghcr-cleanup.yml` deletes the rest on Sundays, at most 150 versions per package and run, while `GHCR_CLEANUP_ENABLED` is `true`. It never reads the released site's images, so none of them is deleted. `scripts/ci/test_ghcr_cleanup.py` tests what it keeps, before each run.

One thing a rollback does not undo: **database migrations.** They only move forward. Rolling the code back past a migration runs the old code against the new schema; a migration that drops or renames something the old code reads needs its own revert migration, shipped forward. And since the old pods keep serving while the migration runs, every migration must leave a schema the running code still works with.

---

## Secrets and variables

The `build` environment accepts jobs from `main` and `v0` only, and its secrets reach only the `images` job, which holds no server or cluster credential.

| `build` secret or variable | Purpose |
| --- | --- |
| `SENTRY_AUTH_TOKEN` (secret) | Source map upload, passed as a BuildKit secret |
| `NEXT_PUBLIC_API_URL`, `FRONTEND_URL` (variables) | read on `v0` only, by the released site's build |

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
- **6 processors and 16 GB, for all four together,** of the machine's 8 and 32. They share one control group with every container and image build their jobs start: the machine's Docker makes those outside the runner, so a `docker` wrapper in each runner adds `--cgroup-parent`. A service, `limits`, writes the group's limits and writes them again after a restart. At 16 GB Linux stops one of their processes, not always one of the largest job; none uses the machine's swap. The first step of each job of `ci.yml` reads the limits, its runner's and the group's, and fails without them; the other workflows and `v0` run within them unchecked. Outside the limits: what the Docker service does itself (pulling, unpacking and pushing images), and `docker compose`, which `contracts` refuses in a job.
- **Each takes one job at a time.** A job queued while WSL is down waits up to 24 hours, `audit.yml`'s Monday run included.
- **They persist between jobs.** The npm, Node and Python caches stay warm, and a secret written under the home directory would outlive its job, so a job writes its credentials under `$RUNNER_TEMP`, which is emptied after each job.
- **They mount the host Docker socket,** which is root-equivalent on that machine. Workflows from outside contributors' forks need approval before they run, and the default `GITHUB_TOKEN` is read-only. Never approve a fork's run without reading its changes.
- **`services:` does not work on them.** A service's port is published on the Docker host, which is not a containerised runner's localhost. A job starts what it needs on the host's daemon, and reaches it from a container on the same Docker network.
- **No job may use `ubuntu-latest`.** GitHub-hosted runners are not used. `.github/actionlint.yaml` declares the `wsl` label.
- **`bta-lab` is not one of them.** It is the k3s lab's runner scale set (Actions Runner Controller, `infra/k8s/README.md`): ephemeral pods, no Docker socket. Only `lab-runner.yml` targets it, run by hand; no CI job does.

---

## Known limitations

**The database image is not pushed to the registry.** It is the official `postgres` image, pulled from Docker Hub by the Compose file, so it needs no build step here. The others (`scripts/ci/images.sh`) are all published, and pinned once a cluster runs them.

**Readiness, not automatic rollback.** A new pod that never becomes ready stops its rolling update, and the old pods keep serving, so a broken image does not take the site down. But nothing reverts it: the Application stays degraded until a fix or a revert is merged (and promoted, on production), and CI's run is green regardless, since it ended at the push.

**A `high` advisory in a development dependency stops nothing.** `npm-audit` fails only on `critical`, and it cannot gate a deploy at all. High-severity advisories, most of them in transitive devDependencies, are printed in the log of every run and nothing forces them to be addressed — the accepted cost of not blocking unrelated deploys on them.
