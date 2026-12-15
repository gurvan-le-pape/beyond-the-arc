// apps/frontend/eslint-rules/enforce-named-props.spec.ts
import rule from "./enforce-named-props.js";
import { FRONTEND, runRule } from "./ruleTester";

const filename = `${FRONTEND}/shared/components/Baseline.tsx`;

runRule("enforce-named-props", rule, {
  valid: [
    {
      filename,
      code: "interface BaselineProps { y: number }\nfunction Baseline({ y }: BaselineProps) { return null; }",
    },
    {
      filename,
      code: "function scale({ y }: { y: number }) { return y; }",
    },
    {
      filename: `${FRONTEND}/shared/utils/baseline.ts`,
      code: "function Baseline({ y }: { y: number }) { return y; }",
    },
  ],
  invalid: [
    {
      filename,
      code: "function Baseline({ y }: { y: number }) { return null; }",
      errors: [{ messageId: "inlineProps", data: { name: "Baseline" } }],
    },
    {
      filename,
      code: "const Baseline = ({ y }: { y: number }) => null;",
      errors: [{ messageId: "inlineProps" }],
    },
    {
      filename,
      code: "const Baseline: React.FC<{ y: number }> = () => null;",
      errors: [{ messageId: "inlineProps" }],
    },
  ],
});
