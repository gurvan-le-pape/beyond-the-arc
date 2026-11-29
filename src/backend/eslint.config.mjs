import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import importSort from "eslint-plugin-simple-import-sort";
import sonarjs from "eslint-plugin-sonarjs";
import pathComment from "./eslint-rules/enforce-file-path-comment.js";
import barrelImport from "./eslint-rules/enforce-barrel-import.js";

export default [
  // Config for all TS files
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: "./tsconfig.json",
        sourceType: "module",
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "simple-import-sort": importSort,
      sonarjs: sonarjs,
      "local-rules": {
        rules: {
          "enforce-file-path-comment": pathComment,
          "enforce-barrel-import": barrelImport,
        },
      },
    },
    rules: {
      // Import sorting
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",

      // TypeScript rules
      "@typescript-eslint/interface-name-prefix": "off",
      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-explicit-any": "off",

      // Report unused variables
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // Recommended additional rules
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      // `error`, not `warn`: `lint:fix` rewrites type imports to `import type`,
      // so at `warn` a tree `lint` passes would still change under `lint:fix`.
      "@typescript-eslint/consistent-type-imports": "error",
      "promise/prefer-top-level-await": "off",
      eqeqeq: ["error", "always"],
      "no-console": "warn",
      "no-void": ["error", { allowAsStatement: false }],

      // SonarJS rules
      "sonarjs/cognitive-complexity": ["error", 15],
      "sonarjs/no-duplicate-string": "warn",
      "sonarjs/no-identical-functions": "error",
      "sonarjs/no-small-switch": "warn",
      "sonarjs/prefer-immediate-return": "warn",

      // Custom rules are `error`, matching the frontend: CI runs `npm run lint`
      // without `--max-warnings`, so a warning never blocks a merge.
      "local-rules/enforce-file-path-comment": "error",
      "local-rules/enforce-barrel-import": "error",
    },
  },
  // Application code only. Violations that predate these rules are recorded in
  // eslint-suppressions.json; anything beyond those counts fails the build.
  {
    files: ["**/*.ts"],
    ignores: ["**/*.spec.ts", "**/*.test.ts", "scripts/**", "test/**"],
    rules: {
      "@typescript-eslint/no-unnecessary-condition": "error",
      complexity: ["error", 10],
      "max-lines-per-function": [
        "error",
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
      "max-params": ["error", 4],
      "max-depth": ["error", 3],
      "sonarjs/no-nested-conditional": "error",
    },
  },
  // Terminus's indicators are injected one constructor parameter each.
  {
    files: ["modules/health/health.controller.ts"],
    rules: { "max-params": "off" },
  },
  // Swagger descriptions and examples repeat because the endpoints they document
  // repeat; a constant would hide the text from the decorator that shows it.
  {
    files: ["**/*.controller.ts", "**/dto/**"],
    rules: { "sonarjs/no-duplicate-string": "off" },
  },
  // CLIs: stdout is their output.
  {
    files: ["scripts/**"],
    rules: { "no-console": "off" },
  },
  // Override for test files
  {
    files: ["**/*.spec.ts", "**/*.test.ts"],
    rules: {
      "sonarjs/no-duplicate-string": "off",
    },
  },
  {
    // `prisma/generated` is the Prisma client: 26 files, written by the
    // generator, gitignored. Linting it passed only because Prisma emits a
    // `/* eslint-disable */` header — strip that one line and the backend goes
    // from 0 errors to 23, so the exit code of a deploy gate was a property of
    // someone else's code generator. ESLint 9 does not read `.gitignore`.
    ignores: ["dist", "node_modules", "*.config.js", "prisma/generated"],
  },
];
