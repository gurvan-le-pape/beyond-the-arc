// apps/frontend/features/organizations/hooks/useCountStat.ts
import { useFormatter, useTranslations } from "next-intl";

/**
 * A header figure that counts something: the number in the locale's format,
 * and its label agreeing with it ("1 club", "12 clubs").
 *
 * @returns a function from what is counted and how many to the figure
 */
export function useCountStat() {
  const t = useTranslations("organizations");
  const format = useFormatter();
  return (
    kind: "committees" | "clubs" | "championships" | "teams",
    count: number,
  ) => ({ value: format.number(count), label: t(`header.${kind}`, { count }) });
}
