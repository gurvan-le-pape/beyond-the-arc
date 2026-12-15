// apps/backend/eslint-rules/enforce-file-path-comment.spec.ts
import { runRule } from "./ruleTester";

// A CommonJS module, and this project does not type-check JavaScript.
const rule: unknown = require("./enforce-file-path-comment.js");

const filename = "/repo/apps/backend/modules/teams/teams.service.ts";
const header = "// apps/backend/modules/teams/teams.service.ts";

runRule("enforce-file-path-comment", rule, {
  valid: [
    { filename, code: `${header}\nexport const a = 1;` },
    { filename: "/elsewhere/x.ts", code: "export const a = 1;" },
  ],
  invalid: [
    {
      filename,
      code: "export const a = 1;",
      errors: [{ messageId: "missingPathComment" }],
      output: `${header}\nexport const a = 1;`,
    },
    {
      filename,
      code: "// modules/teams/old.service.ts\nexport const a = 1;",
      errors: [{ messageId: "incorrectPathComment" }],
      output: `${header}\nexport const a = 1;`,
    },
  ],
});
