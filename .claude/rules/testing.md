---
description: Jest 30 in the backend, Vitest in the frontend — version traps, then what each suite is for.
paths:
  - "apps/**/*.spec.ts"
  - "apps/**/*.spec.tsx"
  - "apps/backend/jest*.js"
  - "apps/backend/test/**"
  - "apps/frontend/vitest*.ts"
  - "apps/frontend/testing/**"
---

# Testing

Upstream sections describe the tools. *Project conventions* says how this repository uses them, each line tagged with where it comes from. What the tags mean, and how much weight each part carries: `CLAUDE.md`, *Rule files*.

## Upstream: Jest 30 (backend only)

- `--testPathPattern` is `--testPathPatterns`. The matcher aliases (`toBeCalled`, `toThrowError`…) are gone.
- `toEqual` ignores non-enumerable properties.
- `using spy = jest.spyOn(…)` restores itself.

## Upstream: Nest and Prisma in tests

- Nest 11 identifies a dynamic module by reference: override by token or provider.
- The generated Prisma client must exist before a spec compiles, which is why `npm run test` generates it first.

## Upstream: Vitest 4 and Testing Library (frontend only)

- `vi.mock` is hoisted above the imports. What its factory reads must come from `vi.hoisted`.
- `userEvent` calls are asynchronous: await them.

## Project conventions

The frontend's are in `docs/frontend-conventions.md`, *Tests*: what earns a test, what may be faked, and how to prove that a test can fail.

- `[project]` The backend has two suites. A unit spec (`*.spec.ts`, beside its module) builds the service with a plain mock of Prisma and asserts on what the service returns, not on the query it sent.
- `[project]` Whether a query is right is for `test/integration/`, on a real, throwaway PostgreSQL of production's version (`docs/ci-cd.md`). No in-memory substitute.
- `[principle]` A test on dates pins the zone and the clock.
- `[principle]` For a bug, the test comes first, encodes the reported symptom, and is seen failing.
