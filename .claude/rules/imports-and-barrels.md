---
description: The backend's barrel files are generated output, the frontend has none, and exactly one tool may own import order.
paths:
  - "apps/backend/barrelsby.json"
  - "apps/frontend/**/*.ts"
  - "apps/frontend/**/*.tsx"
  - "apps/frontend/**/*.mts"
  - "apps/backend/**/*.ts"
---

# Imports and barrel files

> Source tags: `[manifest]` = this repo's `package.json` / `package-lock.json` · `[upstream]` = official docs for the exact locked version · `[principle]` = general engineering practice.

## Barrels are generated output

- **Only `apps/backend` has barrels**: one `index.ts` in each directory that `apps/backend/barrelsby.json` lists, all under `common/`. `barrelsby@2.8.1` writes them, via `npm run barrels` in `apps/backend`. **Regeneration is one-shot: barrelsby 2.8.1 ships no watch mode.** `[manifest]`+`[upstream]`
- **`apps/frontend` has no barrels, and none may be added.** Import a name from the file that defines it. `[project]`
- **Never hand-edit a generated `index.ts`.** Change the source tree or `barrelsby.json` and regenerate. A hand edit is erased by the next run, silently. `[principle]`
- After generating, `npm run barrels` runs `eslint --fix 'common/*/index.ts'`, so the barrels satisfy the backend's lint rules. `[manifest]`
- Regeneration must be idempotent: after `npm run barrels`, `git status` should be clean unless the source tree actually changed. A persistent diff means `barrelsby.json` and the tree disagree — fix the config, don't commit the churn. `[principle]`

> `barrelsby.json` is what decides where barrels appear and what they contain — read it rather than assuming. The options that determine output shape are `location` (`top` / `below` / `all` / `replace` / `branch`), `structure` (`flat` / `filesystem`), `name` (defaults to `index.ts`), `delete`, `include`/`exclude`, `exportDefault`, and `local`. `[upstream]`

## Barrels cause import cycles — import siblings directly

- A module that imports from *its own* barrel creates a cycle: the barrel re-exports the module that is asking for it. `[principle]`
- Import siblings and internal neighbours by direct path. Reserve the barrel for consumers **outside** the directory it fronts. `[principle]`

  ```ts
  // widgets/widget-factory.ts

  // Wrong — pulls in the barrel that re-exports this very file
  import { Thing } from './index';

  // Right — direct path to the sibling
  import { Thing } from './thing';
  ```
- Barrels also defeat tree-shaking when they front modules with side effects, because importing one name pulls the whole barrel's module graph. Keep barrel-fronted directories free of top-level side effects. `[principle]`
- **That is necessary but not sufficient:** without a `"sideEffects"` field a bundler must assume every module may have them and keeps the whole graph anyway. `apps/backend`, which holds the only barrels, declares none, and that costs nothing since it is not bundled. `apps/frontend` declares `"sideEffects": ["*.css"]`, which serves its direct imports. Whether to declare the field is a manifest decision, not a code-layout one. `[manifest]`+`[principle]`

## Exactly one tool may own import order

- **`eslint-plugin-simple-import-sort@12.1.1` owns it, in both applications.** `simple-import-sort/imports` and `simple-import-sort/exports` are `error`, so `lint` rejects any other order and `eslint --fix` writes the right one. `[manifest]`+`[project]`
- **Do not add a second sorter**: not `organize-imports-cli`, not `prettier-plugin-organize-imports`. Both run TypeScript's `organizeImports`, which orders imports by its own rules, so the two fight over the same lines. The plugin's own documentation says to disable ESLint import-ordering rules when it is active. `[upstream]`
- Symptom of a conflict: `npm run lint:fix` succeeds, then `npm run lint` fails on import order, or a file changes back and forth between two tools. An editor that runs `organizeImports` on save is such a tool. `[principle]`

## Unused imports are reported, not removed

- `simple-import-sort` only sorts. `@typescript-eslint/no-unused-vars` reports an unused import and has no autofix for it, so `lint:fix` leaves it in place: delete it by hand. `[upstream]`
- Next.js's automatic JSX runtime needs no `React` import in a file that only uses JSX. `[upstream]`

## Import hygiene

- In `apps/backend`, import `common/` through its barrels (`@common/dto`), which lint enforces, and a module's own DTOs by file. In `apps/frontend`, import the defining file, or a composite component by its folder path. `[project]`
- Do not create a barrel just to shorten an import. Barrels are a public-surface tool: one per module boundary, fronting what the boundary genuinely exports. `[principle]`
- Generated files are consumed, never re-exported through a hand-written wrapper that adds nothing — it doubles the surface you have to keep in sync. `[principle]`
