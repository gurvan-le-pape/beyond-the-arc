// apps/frontend/features/matches/hooks/usePeriodLabel.ts
import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { overtimeNumber } from "@/features/matches/utils/periods";

/**
 * A period's names in the reader's locale: `short` as a filter or an axis
 * writes it (`Q3`, `OT`, `OT2`), `long` as a heading writes it (`Quarter 3`,
 * `Overtime 2`). An overtime is numbered from the second one on.
 *
 * @returns two functions from a 1-based period to its name
 */
export function usePeriodLabel() {
  const t = useTranslations("matches.matchEvents");
  return useMemo(
    () => ({
      short: (period: number) => {
        const overtime = overtimeNumber(period);
        return overtime === null
          ? t("quarterAbbr", { n: period })
          : t("overtimeAbbr", { n: overtime });
      },
      long: (period: number) => {
        const overtime = overtimeNumber(period);
        return overtime === null
          ? t("quarterName", { n: period })
          : t("overtimeName", { n: overtime });
      },
    }),
    [t],
  );
}
