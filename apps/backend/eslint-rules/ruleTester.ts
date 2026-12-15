// apps/backend/eslint-rules/ruleTester.ts
import tsParser from "@typescript-eslint/parser";
import { type Rule, RuleTester } from "eslint";

const tester = new RuleTester({ languageOptions: { parser: tsParser } });

/**
 * Runs `RuleTester` over a rule module written in CommonJS. Jest's global
 * `describe` and `it` are what RuleTester registers its cases with.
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
