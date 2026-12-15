---
name: mutation-check
description: Find what a frontend file's tests would let through, by running Stryker on it and triaging every change no test notices. Use after writing or changing tests for frontend logic (filters, hooks, data shaping, the sitemap), when asked whether tests are good enough, or before trusting a spec that only ever passed. Never as a CI gate, never to raise a score.
---

# Check tests by breaking the code

Coverage says a line ran. It does not say a test would notice the line being wrong. Stryker makes small deliberate changes to the code — a `===` flipped, a condition forced `true`, a callback emptied — and reruns the tests for each. A change every test still passes is a **survivor**: something the tests let through.

The output is a list to read, not a number to reach. Most survivors are noise; the point is the few that are not.

## 1. Pick the files

Files that hold rules a visitor would notice breaking: what is requested, what is offered, what is cleared, what is shown instead of what. Not layout, not a React Aria wrapper, not a page that only assembles parts — the journeys cover those, and their survivors are all noise.

A few files at a time. Measured: one component ~15 s, seven files ~90 s.

## 2. Run it

From `apps/frontend`, where `node_modules` holds the dev dependencies (in a worktree, `npm ci` there first):

```bash
npm run mutate -- --mutate "features/x/useY.ts,features/x/components/Z.tsx"
```

Comma-separated, no spaces. Without `--mutate` it mutates nothing and stops — the config's `mutate` is empty on purpose, so nobody starts an hour-long run by accident. Survivors print with their diff; the full report is `reports/mutation/mutation.json` (gitignored).

## 3. Triage every survivor

For each, ask: **would a visitor see something different?**

Real — write the test:
- **A path no test takes.** The filter chain's tests all chose a league, so the whole committee branch survived. Look for a branch, a level, a status no test sets.
- **A control the tests never use.** Tests that start from a URL already holding a value never exercise the dropdown's `onChange`: emptying it survives. A test must pick the value the way a visitor does.
- **Fixtures too uniform to tell right from wrong.** Every championship U13, every pool 6 matchdays: "ignore the category" and "count the wrong pool" changed nothing the test could see. Make the data differ where the rule decides.
- **One case of several.** The sitemap's "a failing list loses only its own pages" tested leagues; clubs and committees failing survived. Parametrise over every case the rule names.
- **A shown value read back from the link.** A field that drops its value from a shared URL survives a test that only types into it.

Noise — leave it, and say so:
- **Styling**: class names, which score is bold, grid columns.
- **Hints nobody reads**: a sitemap's `changeFrequency`.
- **Equivalent changes**: the code elsewhere already guarantees the result. A condition on `level` when the filter cascade has already cleared the committee; a separate clear callback when the field also empties itself; a fallback the browser sanitises away (an invalid `<input type="date">` value reads `""`).
- **Guards for misconfiguration another step refuses** (the sitemap's missing-origin throw; the image build will not run without `FRONTEND_URL`).

Never write a test that only restates the code to kill a survivor — that is the test this skill exists to catch.

## 4. Prove each new test

Rerun the same `--mutate` list. Each survivor you called real must now be killed. One that still survives means the test does not check what you think — fix the test, not the code.

## 5. Report

Per file: the real gaps found, the tests that close them, and the noise categories left with one line of why. Never report the mutation score as a goal or a result to improve; a file at 60% with only styling surviving is done.
