---
description: Repo layout — four independent npm projects, which scripts belong where, Node runtime floor.
paths:
  - "package.json"
  - "apps/frontend/package.json"
  - "apps/backend/package.json"
  - "e2e/package.json"
  - "package-lock.json"
  - "apps/frontend/package-lock.json"
  - "apps/backend/package-lock.json"
  - "e2e/package-lock.json"
---

# Project layout

> Source tags: `[manifest]` = this repo's `package.json` / `package-lock.json` · `[upstream]` = official docs for the exact locked version · `[principle]` = general engineering practice.

## Four independent npm projects

- The repo contains **four separate npm projects**, each with its own `package.json` **and its own `package-lock.json`**: the repo root, `apps/frontend` (`"name": "frontend"`), `apps/backend` (`"name": "backend"`), and `e2e` (`"name": "beyond-the-arc-e2e"`). `[manifest]`
- The root manifest declares **no `workspaces` key**. These are not npm workspaces — there is no hoisting contract and no single install. Install each project separately. `[manifest]`
- The root project is **tooling-only**: its sole dependencies are `dependency-cruiser`, `jscpd`, `knip`, and `squawk-cli`, all `devDependencies`, and its only scripts are `quality`, `quality:knip`, `quality:dup`, and `quality:deps`. A runtime dependency appearing in the root manifest is a mistake. `[manifest]`
- `apps/frontend` owns the Next.js app; `apps/backend` owns the NestJS service. Application code, application dependencies, and application scripts belong to one of those two — never to the root. `e2e` is **test-only**: its sole dependency is `@playwright/test` and its sole script is `test`. `[manifest]`
- **One exception: a cross-cutting tool.** A tool that covers *both* applications belongs to the root, even though its inputs are application code — splitting it would mean two configs and two sources of truth for one convention. The `quality:*` scripts are that case: `quality:knip`, `quality:dup`, and `quality:deps` each name `apps/frontend` and `apps/backend`. The test is **what the tool must read**, not what it writes: a script that only ever touches one application belongs in that application, as `barrels` does in `apps/backend`. `[manifest]`+`[principle]`

> `apps/frontend` and `apps/backend` are the only application projects among the four. A fifth npm project appearing in the tree means this file needs updating — not working around.

## Run scripts from the owning project

- Run an npm script from the directory whose `package.json` declares it. `npm run build` means one thing in `apps/frontend` (`next build`) and a completely different thing in `apps/backend` (`prisma generate && nest build …`). `[manifest]`
- The root's only scripts are the `quality*` ones listed above. There is no root `build`, `test`, `lint`, or `format`. Do not invent one; go to the project that has it. `[manifest]`
- Tool config resolution is cwd-sensitive, so running a tool from the wrong directory can silently pick up the wrong config rather than failing. Always `cd` into the project first. `[upstream]`+`[principle]`

## Node runtime

- Both applications declare `"engines": { "node": ">=24.0.0" }`. Use Node 24 or newer for all four projects. `[manifest]`
- The **root** and `e2e` manifests declare no `engines`. Treat Node >= 24 as the repo-wide floor anyway, since the root tooling analyses code written for that floor. `[manifest]`+`[principle]`
- Node 24 strips TypeScript types natively for `.ts`/`.mts`/`.cts`, so a `.mts` script can be run directly with `node` and no build step. That path has hard constraints — see `typescript.md` before writing one. `[upstream]`

## Known gaps in the current layout

State these rather than working around them silently.

- Both application manifests are at `"version": "1.0.0"`, which says nothing about what is deployed. Both set `"private": true`, as neither is intended for npm publication: keep it. `[manifest]`+`[principle]`

## Adding a dependency

- Add it to the project that imports it, then commit that project's `package-lock.json` in the same change. `[principle]`
- Never rely on a package resolving through an ancestor `node_modules`. Node's upward resolution means a root-installed package *is* importable from `apps/frontend`, but the dependency is then invisible to that project's manifest and lockfile, and breaks the moment the project is installed on its own. `[manifest]`+`[principle]`
- If both applications need the same library, declare it in both. There is no shared package to put it in. `[manifest]`
