// apps/frontend/eslint-rules/no-translator-prop.spec.ts
import rule from "./no-translator-prop.js";
import { FRONTEND, runRule } from "./ruleTester";

const filename = `${FRONTEND}/features/teams/components/TeamCard.tsx`;

runRule("no-translator-prop", rule, {
  valid: [
    {
      filename,
      code: 'function A() { const t = useTranslations("teams"); return <B label={t("name")} />; }',
    },
    {
      filename,
      code: "function A({ label }: Props) { return <B label={label} />; }",
    },
    {
      filename: "/elsewhere/A.tsx",
      code: "type P = { t: ReturnType<typeof useTranslations> };",
    },
  ],
  invalid: [
    {
      filename,
      code: "type P = { t: ReturnType<typeof useTranslations> };",
      errors: [{ messageId: "translatorType" }],
    },
    {
      filename,
      code: 'function A() { const t = useTranslations("teams"); return <B translate={t} />; }',
      errors: [
        { messageId: "translatorProp", data: { name: "t", component: "B" } },
      ],
    },
    {
      filename,
      code: "async function A() { const t = await getTranslations(); return <B t={t} />; }",
      errors: [{ messageId: "translatorProp" }],
    },
  ],
});
