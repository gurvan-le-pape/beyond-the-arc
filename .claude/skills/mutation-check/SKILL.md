---
name: mutation-check
description: Find what a file's tests would let through, by breaking the code on purpose and sorting every change no test notices - with Stryker in the site, by hand in the API and the engine. Use after writing or changing tests for logic (ranking, filters, hooks, data shaping, the engine's rules), when asked whether tests are good enough, or before trusting a test that only ever passed. Never as a CI gate, never to raise a score.
---

# Check tests by breaking the code

Coverage says a line ran. It does not say a test would notice the line being wrong. So break the code in small ways, a `===` flipped, a condition forced true, a call emptied, and run the tests each time. A change every test still passes is a **survivor**: something the tests let through.

The result is a list to read, not a number to reach. Most survivors are noise; the point is the few that are not.

## 1. Pick the files

Files holding rules someone would notice breaking: what is asked, offered, cleared, counted, refused, written. Not layout, not a React Aria wrapper, not a page or a controller that only assembles parts: journeys and HTTP tests cover those. A few files at a time.

## 2. Break them

**Site.** Stryker, from inside the app's folder with its packages installed. It works today in `apps/frontend`; in `apps/web` only once a change brings the configuration there. About 15 s for one component, 90 s for seven files.

```bash
npm run mutate -- --mutate "path/to/useY.ts,path/to/Z.tsx"
```

Commas, no spaces. Without `--mutate` it breaks nothing and stops, on purpose. Survivors print with their diff.

**API and engine.** No tool is installed, and one is not worth a library for a few files: by hand, on committed code. From inside the app's folder:

```bash
npm test -- path/to/file.spec.ts        # API: its own script, which carries the options Jest needs
docker run --rm -v "$PWD":/app -w /app -e PYTHONDONTWRITEBYTECODE=1 python:3.14-slim \
  sh -c 'pip install -q -r requirements-dev.txt && python -m pytest tests/test_file.py'   # engine
```

The second is how `apps/scheduler` runs today; use the requirements file `apps/engine` has.

0. Run the tests unbroken, and see them pass.
1. List the decisions of the file: each comparison, bound, order, default, early return, and each write.
2. Break one, run that file's tests only, note whether an assertion failed (not a start-up error), and put it back with `git checkout -- <file>`.
3. Choose the breaks a tired person would make: `>` for `>=`, home for away, the first tie rule skipped, a list left unsorted, a transaction that ends too early, an error swallowed.
4. At the end, `git diff` on the code is empty.

A break that fails because the code no longer compiles proves nothing: choose another.

## 3. Sort every survivor

Ask: **would a visitor, a user of the API or the database see something different?**

Real, write the test:
- **A path no test takes**: a branch, a level, a status no test sets.
- **A control the tests never use.** Starting from an address that already holds a value never exercises the control: pick the value as a visitor does.
- **Examples too alike to tell right from wrong.** Every championship U13, every pool of six, teams never level: make the data differ where the rule decides.
- **One case of several.** Test every case the rule names.
- **An order that happens to be right.** Give the input reversed.

Noise, leave it and say so:
- Styling, and hints nobody reads.
- Changes that give the same result, because the code elsewhere already guarantees it.
- Guards against a mistake another step already refuses.

Never write a test that only repeats the code to kill a survivor: that is the test this skill exists to catch.

## 4. Prove each new test

Break the same thing again. Each survivor you called real must now fail a test. If it does not, the test does not check what you think: fix the test, not the code.

## 5. Report

Per file: the real gaps found, the tests that close them, and the noise left with one line of why. Never report a score as a goal: a file where only styling survives is done.
