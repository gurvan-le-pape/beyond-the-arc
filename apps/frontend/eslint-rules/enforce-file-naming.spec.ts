// apps/frontend/eslint-rules/enforce-file-naming.spec.ts
import rule from "./enforce-file-naming.js";
import { FRONTEND, runRule } from "./ruleTester";

const teams = `${FRONTEND}/features/teams`;
const code = "export const a = 1;";

runRule("enforce-file-naming", rule, {
  valid: [
    { filename: `${teams}/api/useTeams.ts`, code },
    { filename: `${teams}/api/teams.service.ts`, code },
    { filename: `${teams}/hooks/useTeamsFilterState.ts`, code },
    { filename: `${teams}/hooks/useTeamsFilterState.spec.ts`, code },
    { filename: `${teams}/constants/sortKeys.ts`, code },
    { filename: `${teams}/utils/formatRecord.ts`, code },
    { filename: `${teams}/utils/renderRecord.tsx`, code },
    { filename: `${teams}/types/Team.ts`, code },
    { filename: `${teams}/components/whatever-name.ts`, code },
    { filename: `${FRONTEND}/shared/hooks/use-anything.ts`, code },
  ],
  invalid: [
    {
      filename: `${teams}/api/use-teams.ts`,
      code,
      errors: [{ messageId: "hookNotCamelCase" }],
    },
    {
      filename: `${teams}/hooks/teamsFilterState.ts`,
      code,
      errors: [{ messageId: "hooksDirNaming" }],
    },
    {
      filename: `${teams}/constants/SortKeys.ts`,
      code,
      errors: [{ messageId: "constantsNaming" }],
    },
    {
      filename: `${teams}/constants/sortKeys.tsx`,
      code,
      errors: [{ messageId: "constantsNaming" }],
    },
    {
      filename: `${teams}/utils/FormatRecord.ts`,
      code,
      errors: [{ messageId: "utilsNaming" }],
    },
    {
      filename: `${teams}/types/team.ts`,
      code,
      errors: [{ messageId: "typesNaming" }],
    },
  ],
});
