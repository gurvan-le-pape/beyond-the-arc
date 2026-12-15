// apps/backend/eslint-rules/enforce-barrel-import.spec.ts
import { runRule } from "./ruleTester";

// A CommonJS module, and this project does not type-check JavaScript.
const rule: unknown = require("./enforce-barrel-import.js");

const filename = "/repo/apps/backend/modules/teams/teams.service.ts";

runRule("enforce-barrel-import", rule, {
  valid: [
    { filename, code: 'import { PaginationQueryDto } from "@common/dto";' },
    {
      filename,
      code: 'import { PaginationQueryDto } from "@common/dto/index";',
    },
    { filename, code: 'import { TeamDto } from "./dto/team.dto";' },
    { filename, code: 'import { Injectable } from "@nestjs/common";' },
  ],
  invalid: [
    {
      filename,
      code: 'import { ApiErrorResponseDto } from "@common/dto/api/api-error-response.dto";',
      errors: [
        {
          messageId: "useBarrelImport",
          data: {
            barrelPath: "@common/dto",
            foundPath: "@common/dto/api/api-error-response.dto",
          },
        },
      ],
      output: 'import { ApiErrorResponseDto } from "@common/dto";',
    },
    {
      filename,
      code: 'import { parseBoxScore } from "@common/utils/box-score.mapper";',
      errors: [{ messageId: "useBarrelImport" }],
      output: 'import { parseBoxScore } from "@common/utils";',
    },
  ],
});
