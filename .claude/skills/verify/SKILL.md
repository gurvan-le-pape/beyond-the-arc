---
name: verify
description: Prove a change works by running the real app, not by reading it — boot the stack, run the end-to-end journeys, then check the change's own effect in a browser or over HTTP. Use before calling any behavioural change done, when asked to verify, test in the app, or check that something works, and before opening a PR that changes what a user or an API client sees.
---

# Verify a change by running it

Lint, typecheck and unit tests say the code is consistent with itself. They do not say the site works: none of them starts the app. A change is verified when the running app was seen doing the new thing, and the journeys still pass.

## 1. Pick the stack

| The change touches | Run against |
|---|---|
| a page, a component, an endpoint, a query, copy | the **dev stack** |
| a Dockerfile, a dependency, the build or Next config, caching, startup, env vars, migrations | the **production images** |

Dev stack, from the repo root (the main checkout holds `.env`):

```bash
make up-dev                                   # rebuilds; then wait for:
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/en   # 200
```

The dev frontend serves the code of the checkout it was started from. Changes made in a worktree reach it only if the stack was started from that worktree.

Production images, from the repo root. This builds the four images (several minutes), seeds one league, and runs the journeys:

```bash
E2E=1 scripts/ci/boot-check.sh
```

## 2. Run the journeys

Against the dev stack:

```bash
make e2e                                      # every journey, desktop and mobile
make e2e ARGS="--project desktop -g match"    # a subset
```

It requests every route first, because a cold dev server compiles routes on demand. A test that fails is a defect, in the app or in the test: find which. Never rerun until it passes, and never raise a timeout to make it pass. If a dev-only slowness is the cause, prove it by rerunning once warm, then fix the cause (as the route warm-up does).

Keep the journeys in `e2e/tests/` to the paths a visitor takes. Add one only for a new page or a new path between pages.

## 3. Check the change itself

The journeys prove nothing about a change they don't touch. Write a one-off probe that **asserts the effect**: the new column shows, the filter changes the URL, the endpoint returns the new field. Put it in the scratchpad, not the repo.

- **HTTP**: `curl -s localhost:4000/api/<path> | jq` for the API, and `curl -s localhost:3000/en/<path>` for server-rendered HTML.
- **Browser**: client-fetched data (TanStack Query) is not in the server HTML. Use Playwright in its image, since this machine's own browsers lack system libraries:

  ```bash
  docker run --rm --network host -v "$PWD":/w -w /w --user "$(id -u):$(id -g)" -e HOME=/tmp \
    "$(sed -n 's/^playwright=//p' scripts/ci/boot-check.sh)" node probe.mjs
  ```

  `probe.mjs` imports from `@playwright/test`, installed beside it (`npm i @playwright/test@<the version in e2e/package.json>`).

Traps:
- **Hydration.** A click before React wires the page does nothing, and reads as "no error". Assert the click's effect, never its absence.
- **Mid-recompile.** A page loaded seconds after an edit may miss hydration. Request it once with curl first.
- **The cache.** Server-rendered pages can come from the frontend's cache, so a page that renders proves nothing about the backend behind it. Check the API directly.
- **Before and after.** For a change that should alter what renders, capture the same probe on `main` (or on production, which runs `main`) and on the change, and diff them.

## 4. Report

Say what ran and what it showed: the commands, the journeys' pass count, the probe's assertions and their output. Say what was **not** verified and why. "Typecheck passes" is not verification.
