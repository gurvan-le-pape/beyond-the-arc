// apps/frontend/eslint-rules/no-cross-composite-import.spec.ts
import rule from "./no-cross-composite-import.js";
import { frontendTree, runRule } from "./ruleTester";

const root = frontendTree([
  "features/demo/components/match-card/index.tsx",
  "features/demo/components/match-card/Score.tsx",
]);
const outside = `${root}/features/other/components/Page.tsx`;
const sibling = `${root}/features/demo/components/MatchList.tsx`;
const inside = `${root}/features/demo/components/match-card/Header.tsx`;

runRule("no-cross-composite-import", rule, {
  valid: [
    {
      filename: outside,
      code: 'import { MatchCard } from "@/features/demo/components/match-card";',
    },
    {
      filename: outside,
      code: 'import { MatchCard } from "@/features/demo/components/match-card/index";',
    },
    { filename: inside, code: 'import { Score } from "./Score";' },
    { filename: outside, code: 'import { useState } from "react";' },
    { filename: outside, code: 'import { cn } from "@/shared/utils/cn";' },
  ],
  invalid: [
    {
      filename: outside,
      code: 'import { Score } from "@/features/demo/components/match-card/Score";',
      errors: [
        {
          messageId: "noReachingIn",
          data: {
            composite: "match-card",
            compositePath: "@/features/demo/components/match-card",
          },
        },
      ],
    },
    {
      filename: sibling,
      code: 'import { Score } from "./match-card/Score";',
      errors: [
        {
          messageId: "noReachingIn",
          data: { composite: "match-card", compositePath: "./match-card" },
        },
      ],
    },
  ],
});
