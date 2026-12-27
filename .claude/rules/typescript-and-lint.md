---
description: TypeScript 6 defaults, ESLint 9, Prettier 3, scripts run directly by Node, and the four npm projects — for work on configuration.
paths:
  - "apps/*/tsconfig*.json"
  - "apps/*/eslint.config.mjs"
  - "apps/*/eslint-rules/**"
  - "apps/frontend/scripts/**"
  - "apps/backend/barrelsby.json"
  - "**/package.json"
  - "**/package-lock.json"
  - ".prettierrc*"
---

# TypeScript, lint and packages

Upstream sections describe the tools. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream: TypeScript 6

- New defaults: `strict: true`, `module: esnext`, `target: es2025`, `rootDir: "."`, `noUncheckedSideEffectImports: true`, and `types: []`.
- `types: []` is the one that bites. "Cannot find name 'process'" or "'describe'" means the tsconfig must name `node` or `jest`, and the project must declare that `@types` package itself.
- Removed: `moduleResolution: classic`, `module: amd`, `umd` and `system`, `outFile`. Deprecated until 7: `target: es5`, `moduleResolution: node`, `baseUrl`. Without `baseUrl`, a `paths` entry starts with `./`.
- `ignoreDeprecations: "6.0"` hides what version 7 removes. It migrates nothing.
- `tsc file.ts` is an error where a `tsconfig.json` exists.
- `namespace Foo {}`, not `module Foo {}`; `import … with { type: "json" }`, not `assert`.

## Upstream: `.mts` scripts run by Node

Node 24 strips types and reads no `tsconfig.json`:

- no `enum`, runtime namespace, parameter property or decorator, and no `paths` alias;
- `import type` for types, and a file extension in every relative import;
- `.tsx` is not supported.

`verbatimModuleSyntax` and `erasableSyntaxOnly` make `tsc` check this.

## Upstream: ESLint 9

- The flat config is looked up from the working directory upwards; Prettier's from the file being formatted.
- Exit code 1 is a lint error, 2 a broken configuration. One exception here: `CLAUDE.md`, on `lint:prune`.
- `ignores` alone in a config object is global. Beside any other key, it only scopes that object.
- Quote globs, or the shell expands them.
- Both flat presets of `eslint-plugin-react-hooks` 7 are the React Compiler's rule set. For the classic pair, enable `rules-of-hooks` and `exhaustive-deps` by name.
- `eslint-config-next` is not installed: `@next/eslint-plugin-next` is wired by hand.

## Upstream: Prettier 3, barrelsby

- Prettier loads no plugin on its own: each must be in `plugins`.
- `prettier-plugin-organize-imports` and `organize-imports-cli` sort by TypeScript's rules, and would undo `simple-import-sort`'s order. An editor that organises imports on save does too.
- `simple-import-sort` sorts and removes nothing: delete an unused import by hand.
- `barrelsby` 2 has no watch mode, and overwrites a hand edit in a barrel.

## Upstream: npm

- `npm ci` installs the lockfile; `npm install` may rewrite it. After a conflict, reapply the dependency change on the incoming lockfile: deleting it upgrades everything.
- `openapi-typescript` 7 declares TypeScript 5 as its peer, hence the frontend's `overrides`. Without it, `npm ci` fails.

## Project conventions

- `[manifest]` Four npm projects, each with its own lockfile and no workspaces: the root (tools that read both applications), `apps/frontend`, `apps/backend` and `e2e`. A dependency is declared in the project that imports it.
- `[project]` `eslint-plugin-simple-import-sort` owns import order, alone, in both applications.
- `[manifest]` Prettier is pinned to one exact version, the same in both applications: a formatter's update rewrites the tree.
- `[manifest]` The React Compiler and its lint rules are off. Turning them on is a decision of its own, not a side effect of a preset.
