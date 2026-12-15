// apps/frontend/eslint-rules/no-mixed-type-file.spec.ts
import rule from "./no-mixed-type-file.js";
import { FRONTEND, runRule } from "./ruleTester";

const filename = `${FRONTEND}/features/teams/types/Team.ts`;
const generated =
  'import type { components } from "@/shared/types/api.generated";\n' +
  'export type Team = components["schemas"]["TeamDto"];\n';

runRule("no-mixed-type-file", rule, {
  valid: [
    { filename, code: generated },
    { filename, code: "export interface TeamFilters { search: string }" },
    {
      filename: `${FRONTEND}/features/teams/utils/team.ts`,
      code: `${generated}export interface TeamFilters { search: string }`,
    },
  ],
  invalid: [
    {
      filename,
      code: `${generated}export interface TeamFilters { search: string }\nexport const DEFAULT = 1;`,
      errors: [{ messageId: "mixedTypeFile" }, { messageId: "mixedTypeFile" }],
    },
  ],
});
