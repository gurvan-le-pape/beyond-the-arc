// apps/frontend/eslint-rules/enforce-component-file-layout.spec.ts
import rule from "./enforce-component-file-layout.js";
import { FRONTEND, runRule } from "./ruleTester";

const filename = `${FRONTEND}/features/teams/components/TeamCard.tsx`;

const ordered = [
  '"use client";',
  'import { cn } from "@/shared/utils/cn";',
  "type Option = string;",
  "const LABELS = {};",
  "function formatName() { return 1; }",
  "function Row() { return null; }",
  "interface TeamCardProps { id: number }",
  "export function TeamCard({ id }: TeamCardProps) { return null; }",
  'export { Other } from "./Other";',
].join("\n");

runRule("enforce-component-file-layout", rule, {
  valid: [
    { filename, code: ordered },
    // A *Props type with no component of its name is an ordinary type.
    {
      filename,
      code: "export interface BaseProps { id: number }\nconst LIMIT = 3;",
    },
    // Out of scope: only .tsx modules.
    {
      filename: `${FRONTEND}/features/teams/utils/format.ts`,
      code: "function format() { return 1; }\nconst LIMIT = 3;",
    },
  ],
  invalid: [
    {
      filename,
      code: "function formatName() { return 1; }\nconst LIMIT = 3;",
      errors: [
        {
          messageId: "outOfOrder",
          data: { what: "`LIMIT`", section: "constant", previous: "helper" },
        },
      ],
    },
    {
      filename,
      code: 'const LIMIT = 3;\nimport { cn } from "@/shared/utils/cn";',
      errors: [{ messageId: "outOfOrder" }],
    },
    {
      filename,
      code: "interface TeamCardProps { id: number }\nfunction Row() { return null; }\nexport function TeamCard() { return null; }",
      errors: [
        {
          messageId: "propsNotAdjacent",
          data: { props: "TeamCardProps", component: "TeamCard" },
        },
      ],
    },
    {
      filename,
      code: "export function TeamCard() { return null; }\nfunction Row() { return null; }",
      errors: [
        {
          messageId: "privateAfterExported",
          data: { name: "Row", exported: "TeamCard" },
        },
      ],
    },
  ],
});
