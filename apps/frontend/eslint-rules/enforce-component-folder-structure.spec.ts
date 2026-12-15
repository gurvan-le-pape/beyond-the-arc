// apps/frontend/eslint-rules/enforce-component-folder-structure.spec.ts
import rule from "./enforce-component-folder-structure.js";
import { frontendTree, runRule } from "./ruleTester";

const root = frontendTree(["features/demo/components/match-card/index.tsx"]);
const components = `${root}/features/demo/components`;
const code = "export const a = 1;";

runRule("enforce-component-folder-structure", rule, {
  valid: [
    { filename: `${components}/MatchCard.tsx`, code },
    { filename: `${components}/MatchCard.spec.tsx`, code },
    { filename: `${components}/match-card/index.tsx`, code },
    { filename: `${components}/match-card/Score.tsx`, code },
    { filename: `${components}/match-card/useCardState.ts`, code },
    { filename: `${components}/match-card/types.ts`, code },
    { filename: `${components}/match-card/formatScore.ts`, code },
    { filename: `${components}/a/b/c/d/e/Score.tsx`, code },
    { filename: `${root}/shared/components/table/variants.ts`, code },
  ],
  invalid: [
    {
      filename: `${components}/index.ts`,
      code,
      errors: [{ messageId: "noBarrel" }],
    },
    {
      filename: `${components}/_MatchCard.tsx`,
      code,
      errors: [
        { messageId: "noUnderscorePrefix" },
        { messageId: "colocatedOutsideComposite" },
      ],
    },
    {
      filename: `${components}/MatchCard/Score.tsx`,
      code,
      errors: [{ messageId: "folderNotKebab" }],
    },
    {
      filename: `${components}/hooks/useCardState.ts`,
      code,
      errors: [
        { messageId: "noLayerDirInComponents" },
        { messageId: "colocatedOutsideComposite" },
      ],
    },
    {
      filename: `${components}/a/b/c/d/e/f/Score.tsx`,
      code,
      errors: [{ messageId: "depthExceeded" }],
    },
    {
      filename: `${components}/useStray.ts`,
      code,
      errors: [{ messageId: "colocatedOutsideComposite" }],
    },
    {
      filename: `${components}/match-card/Score_helpers.ts`,
      code,
      errors: [{ messageId: "invalidFileName" }],
    },
  ],
});
