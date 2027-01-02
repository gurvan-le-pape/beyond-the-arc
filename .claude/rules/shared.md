---
description: Rules true in all three apps.
paths: ["apps/**", "fixtures/**", "docs/**", "docker/**", "infra/**", "e2e/**", "scripts/**", ".github/**"]
---

# Shared

| Rule | Checked by |
|---|---|
| Only the engine writes, and never leagues, committees or clubs; the API's role only reads, and not the engine's notes; neither role migrates | `apps/api/prisma/rights.sql`, applied after every migration and every restore; `apps/api/test/database/rights.spec.ts` as each real role, where a table without its line fails. The engine's notes: `live.spec.ts`, beside it |
| Lists stored in a row are whole: no NULL inside, no empty list of plays, no negative period | a test per refusal: `seasons.spec.ts` for the ties of a season's row, `matches.spec.ts` for the periods of a match, `live.spec.ts` for a match being played, `finished.spec.ts` for the plays of a finished one, where what a play does not have is written as `docs/match-plays.md` says |
| A schema change is a new migration; one already merged is never edited | `contracts` |
| A migration is hand-written SQL first, then `make migration` reads the schema file back from it; every CHECK is named after its rule | `api` (`scripts/migration.sh --check`): a schema file that differs, a CHECK with PostgreSQL's own name, an operation squawk calls unsafe. Prisma cannot see a CHECK that is missing: `apps/api/test/database`, a refused row for each rule, and a rule without one fails |
| A migration leaves a schema the running release still works with | `images-check` (`scripts/ci/previous-release-check.sh`), on a pull request that adds one or changes a right, each program as its own role; with a match to play, to write |
| A migration that must be all-or-nothing says `BEGIN`/`COMMIT` itself | review |
| The OpenAPI file and the web's generated types are fresh | `contracts`, to port |
| A package that `web` and `api` both name has one version | `contracts` |
| One Node version, in `.nvmrc`, read by CI, images and local stack | `contracts`: another version named anywhere |
| Every image pinned by digest | `contracts` |
| Every service of the local stack has `init: true` and a processor limit, 6 in all | `contracts` |
| Exact versions; the engine's requirements pinned with `==` | lockfiles; `contracts`: an unpinned line |
| No known high advisory in production dependencies | `contracts` (`scripts/ci/audit.sh`): high or critical for `web` and `api`, any for the engine |
| No secret in clear in the repository; cluster secrets are sealed | `contracts`: gitleaks on each commit of a pull request |
| No client address, personal data or request body in logs, metric labels or Sentry | `apps/web/src/sentry.options.spec.ts` for the site's reports; `apps/api/test/app.spec.ts` for the API's logs and reports (caller's address, headers, cookies, query, body); `apps/engine/tests/test_commands.py` for the engine's. An error's own message is covered in none: an address checks its input before the database sees it, review |
| A document's links, file paths and `make` targets exist | `contracts`; a file named before it exists is in `PLANNED` (`scripts/ci/contracts.py`) |
| Cloudflare is emptied by the cluster (after each sync, at the end of `season`), never from CI or by hand | review |
| Every alert links to its section of `docs/operations.md` | `contracts`: an alert rule without a link, or to a heading that does not exist |

## Read in review, no machine checks them

- English everywhere: names, comments, commits, docs. Only the message files of `apps/web` hold French.
- A comment says what is true now and why, never what the code used to be. A file starts with what it is for when its name is not enough. No comment on every export: write one where names and types cannot say it (a unit, a range, an order that matters).
- A test exists to catch a real mistake, never to raise coverage. Logic tests are mutation-checked once by hand (`mutation-check`).
- Decision records are never edited once accepted and never removed; a new one replaces an old one.
- A change updates its document in the same pull request. Documents say why; lists (endpoints, tables, CI jobs) are generated, never written.
- The API is public and read-only: no partial access control (secret header, hidden route). An id in an address grants nothing. A change that widens exposure says so in its pull request.
