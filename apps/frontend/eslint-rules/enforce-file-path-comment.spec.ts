// apps/frontend/eslint-rules/enforce-file-path-comment.spec.ts
import rule from "./enforce-file-path-comment.js";
import { FRONTEND, runRule } from "./ruleTester";

const filename = `${FRONTEND}/shared/utils/cn.ts`;

runRule("enforce-file-path-comment", rule, {
  valid: [
    {
      filename,
      code: "// apps/frontend/shared/utils/cn.ts\nexport const a = 1;",
    },
    { filename: "/elsewhere/x.ts", code: "export const a = 1;" },
  ],
  invalid: [
    {
      filename,
      code: "export const a = 1;",
      errors: [{ messageId: "missingPathComment" }],
      output: "// apps/frontend/shared/utils/cn.ts\nexport const a = 1;",
    },
    {
      filename,
      code: "// a note\nexport const a = 1;",
      errors: [{ messageId: "missingPathComment" }],
      output:
        "// apps/frontend/shared/utils/cn.ts\n// a note\nexport const a = 1;",
    },
    {
      filename,
      code: "// apps/frontend/shared/utils/old.ts\nexport const a = 1;",
      errors: [{ messageId: "incorrectPathComment" }],
      output: "// apps/frontend/shared/utils/cn.ts\nexport const a = 1;",
    },
    {
      filename,
      code: "// shared/utils/cn.ts\nexport const a = 1;",
      errors: [{ messageId: "incorrectPathComment" }],
      output: "// apps/frontend/shared/utils/cn.ts\nexport const a = 1;",
    },
  ],
});
