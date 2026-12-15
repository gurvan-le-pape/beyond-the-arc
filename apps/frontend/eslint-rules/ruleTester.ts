// apps/frontend/eslint-rules/ruleTester.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import tsParser from "@typescript-eslint/parser";
import { type Rule, RuleTester } from "eslint";
import { describe, it } from "vitest";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

/** An apps/frontend that exists nowhere on disk, for rules that read only the path. */
export const FRONTEND = "/repo/apps/frontend";

/**
 * Runs `RuleTester` over a rule module written in CommonJS.
 *
 * @param name - the rule's name, as the test title
 * @param rule - the rule module
 * @param tests - the valid and invalid cases
 */
export function runRule(
  name: string,
  rule: unknown,
  tests: Parameters<RuleTester["run"]>[2],
): void {
  tester.run(name, rule as Rule.RuleModule, tests);
}

/**
 * Creates an empty apps/frontend tree under the OS temp directory, for rules
 * that ask the disk whether a folder is a composite (holds an index.tsx).
 *
 * @param files - paths below apps/frontend to create, empty
 * @returns the tree's apps/frontend directory
 */
export function frontendTree(files: string[]): string {
  const root = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "eslint-rules-")),
    "apps/frontend",
  );
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), "");
  }
  return root;
}
