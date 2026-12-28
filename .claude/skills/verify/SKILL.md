---
name: verify
description: Prove a change works by running it, not by reading it - start the app or the stack, run the end-to-end journeys, then check the change's own effect in a browser, over HTTP or in the database. Use before calling any behavioural change to web, api or engine done, when asked to verify, test in the app, or check that something works, and before opening a pull request.
---

# Verify a change by running it

Lint, types and unit tests say the code agrees with itself. They do not say it works: none of them starts anything. A change is verified when the running program was seen doing the new thing, and the journeys still pass.

## What exists when

V1 is built beside the old site, so the commands arrive one by one. Look at `make` and at the app's folder before trusting a line of this page.

| Command | From which change on |
|---|---|
| `make e2e`, `scripts/ci/boot-check.sh` | Now, against the old site. `boot-check.sh` also runs V1's journeys (`e2e/v1`); the change that brings V1's local stack makes `make e2e` theirs |
| `make up-dev` | Now, the old site's stack, until V1's local stack replaces it |
| An app's own scripts (`npm run …`, `python -m …`) | The change that adds `apps/web`, `apps/api` or `apps/engine` |
| `make up`, `make check-web`, `check-api`, `check-engine` | The change that brings V1's local stack |
| `make migration` | The first change of step 1 |

Before `make up` exists, start the one app you changed from inside its folder, with a disposable PostgreSQL 18 container if it needs one. Remove what you started.

## 1. Pick what to run

| The change touches | Run |
|---|---|
| A page, a component, an address, a query, words | The local stack |
| A Dockerfile, a dependency, the build, configuration, start-up, environment variables, a migration | The production images: `scripts/ci/boot-check.sh`, several minutes. With `E2E=1` it also runs the journeys |
| The engine | Its command against a disposable database, on a clock you set |
| Documents, rules, skills | A fresh session that uses them |

The stack serves the code of the checkout it was started from: from a worktree, start it there, after copying the main checkout's `.env` (ignored by Git). The site answers on `localhost:3000`, the API on `localhost:4000/api`; wait until `curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/en` says 200. No heavy local run while CI runs, and never two together: they share this machine.

## 2. Run the journeys

```bash
make e2e                                      # every journey, desktop and mobile
make e2e ARGS="--project desktop -g match"    # some of them
```

A test that fails is a defect, in the app or in the test: find which. Never rerun until it passes, never raise a timeout to make it pass.

## 3. Check the change itself

The journeys prove nothing about a change they do not touch. Write a small probe that **asserts the effect**, in the scratchpad, not in the repository.

- **api**: `curl -si` the address. Read the status, the `Cache-Control` and the body, then try what a visitor could send wrong: an unknown parameter, a value out of bounds, a number nobody has.
- **web, drawn on the server**: `curl` the page and look for the text in the HTML. Read the status and `Cache-Control` too, also with the API stopped: a failed page must be an error, and not one that gets kept.
- **web, in the browser**: live figures, search, the map and the shots are not in the HTML. Use Playwright in its image, since this machine's browsers lack system libraries:

  ```bash
  docker run --rm --network host -v "$PWD":/w -w /w --user "$(id -u):$(id -g)" -e HOME=/tmp \
    "$(sed -n 's/^playwright=//p' <repository>/scripts/ci/boot-check.sh)" node probe.mjs
  ```

  `probe.mjs` imports `@playwright/test`, installed beside it at the version in `e2e/package.json`.
- **engine**: run the command, then read the rows it wrote with SQL. Stop it in the middle and start it again: the result must be the same as without the stop. A change to the play is seen only in averages: the season sample.

Traps:
- **Hydration.** A click before React is ready does nothing and looks like "no error". Assert what the click does, never that nothing went wrong.
- **Mid-recompile.** A page loaded seconds after an edit may not hydrate. Request it once first.
- **Caches.** A page that renders proves nothing about the API behind it. Ask the API directly.
- **Before and after.** Run the same probe on `main` and on the change, and compare.

## 4. Report

Say what ran and what it showed: commands, the journeys' count, the probe's assertions and output. Say what was **not** verified, and why. "The types pass" is not a verification.
