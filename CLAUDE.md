# CLAUDE.md

**Beyond The Arc**: French basketball, simulated. Real leagues, committees and clubs; generated seasons, teams, players and matches, played live by an engine. Public, read-only, no accounts.

## The three apps

| App | What it is | Stack |
|---|---|---|
| `apps/web` | The site, 17 pages, drawn on the server | Next 16, React 19, Tailwind 4, React Aria |
| `apps/api` | The public API, 22 GET addresses under `/api`, reads only | Nest 12, Prisma 7, PostgreSQL 18 |
| `apps/engine` | Writes everything: `season` once a year by hand, `match` all the time | Python 3.14, psycopg 3 |

They are built beside the old site (`apps/frontend`, `apps/backend`, `apps/scheduler`), which stays on `main`, unchanged, until the change that removes it. The live site is branch `v0`, and its guidance is the `CLAUDE.md` of that branch.

Three separate npm/pip projects, no workspaces. The web knows the API only through `docs/openapi.json` and the types generated from it. Code lives under `src/` in each app, configuration at the top.

Rules load by path: `.claude/rules/web.md`, `api.md`, `engine.md`, and `shared.md` for all of them and everything around them. V1 is built in the order of `docs/build-order.md` (steps 0 to 7): a step starts only once the previous one's gate is passed, and no page before the match page is approved beside its preview. Launch: every line of `docs/launch.md` ticked with its proof, then the owner alone says go; going back to the old site is the owner's decision too, at any time in the two weeks after. Why things are built this way: `docs/` and `docs/adr/`. Procedures are skills: `verify`, `mutation-check`; `add-endpoint` comes with the first address (step 4), `add-page` with the match page (step 5).

## Run and prove a change

```bash
make up                 # local stack in Docker Compose
make check-web          # lint, types, tests of one app; also check-api, check-engine
make e2e                # journeys against the running stack
```

`make up` and `make check-*` exist from the change that brings V1's local stack, at the end of step 0. Before it, run an app's own scripts from inside its folder, from the change that adds the app. `make e2e` exists: it runs the old site's journeys until the change that starts V1's.

`make check-*` runs the static checks (lint, types, unit tests, builds) bare-metal from inside the app's folder, as CI does. A behavioural change is done only when it has been run: follow `verify`. Startup is proved only by booting the images (`scripts/ci/boot-check.sh`, which starts the old site's images and V1's).

## How work is delivered

| Rule | Checked by |
|---|---|
| One coherent subject per pull request (closely related changes of the plan may share one, never across a gate), described with `.github/pull_request_template.md`: what changes, why, what was checked; 250 words at most | skill `v1-before-push` |
| Titles of commits and pull requests: `type: what it does`, 72 characters, no scope; feat, fix, perf, refactor, test, docs, build, ci, chore | skill `v1-before-push` |
| Run the skill `v1-before-push`, kept on the owner's computer, before each push: checks, proof, approved pages, a second reader with a fresh context who also looks for the checks the change owns | review |
| Merge commit, never squash; one merge at a time, `main` CI and staging finished before the next | review: the ruleset allows every merge method |
| `gate` green before merging | ruleset, exists |
| No open Sonar finding: fix it; only the owner approves an exception. No analysis is not a clean one. Coverage and duplication are measured, not required | `sonarcloud`, in `gate`; it is green when Sonar does not answer, and says so |
| The agent merges on proof: `gate` green, the change's own proof seen, nothing left from the second reader. Anything that touches production, Cloudflare, GitHub settings, a token, a cost or data to delete waits for the owner's yes. Nothing is merged on `main` while the release candidate is frozen | review |
| A fix to the old site goes to branch `v0`, fixes only | ruleset on `v0`, exists; fixes only: review |
| Updates: at most one PR per app from each Monday report, a security fix the same day, a major alone after its migration guide, releases 7 days old | Renovate report, to port; review |
| Versions, from step 7: one file, `VERSION`, the only place, changed only for what visitors notice; the OpenAPI file reads it; the git tag is set at release on the commit already built | `contracts`; the served version read in the boot test; a CI job on each `v1.2.3` tag, equal to the file, to write |
| Production, once V1 is on it (until then it follows `v0`), runs only commits staging has run, images and configuration together, from the branch `production`; what only production has waits for the owner's yes | the promotion's refusals; ruleset on `production`, to write |

## Never

| Never | Why | Checked by |
|---|---|---|
| `prisma migrate dev` against anything but the local database | it can drop and recreate data | `make migration` refuses a non-local URL, to write |
| Edit a migration once merged | `migrate deploy` silently ignores the edit | `contracts` |
| Change a cluster by hand, except by a procedure of `docs/operations.md` (promoting a `v0` fix, the way back once the owner has asked for it, replaying a `no_result` match, a restore test); the switch-day acts only with the owner's go | Argo CD owns both clusters; CI holds no cluster access | no credentials in CI, exists; review |
| Run the season command on production before staging | a season is written once a year and never undone lightly | review |
| Run the load test from CI or against production | it needs staging and many minutes | `contracts`: k6 named in a workflow |
| Heavy local checks while CI runs | the runners share this machine; the local database restarted on 2026-12-23 | review; the 6-processor ceiling limits the damage; each CI job fails without its limit, to write |
| Add a library without a reason in its pull request | each one is code to keep updated and audited | review |

## Order of authority

1. **Machine checks**: lint rules, tests, CI jobs. They fail the build.
2. **This file**.
3. **The rule pages**. Their library traps are authoritative on library behaviour, their rules yield to this file.

A conflict between two of these, or between a rule and the code, is a signal: one is stale. Say so; never edit a rule to match the code.

A rule line says what checks it: a check that exists, one "to port" from `v0`, one "to write", or review. No check of an app exists before the change that adds the app. The change that brings the code writes its check, shows it refusing a mistake, and corrects the line here. Keep these pages short and true: a change that makes a line false corrects it.

## Looking up libraries

Several libraries are past the model's training. Next's own docs for the installed version: `apps/web/node_modules/next/dist/docs/` (pointed at by `apps/web/AGENTS.md`, left as Next writes it); both exist from the change that adds `apps/web`. Otherwise the library's `llms.txt` (Next, Nest; for Prisma 7 `https://www.prisma.io/docs/llms/orm-v7.txt`, since the main index describes 8), then Context7. This repository's conventions are settled here, not upstream.
