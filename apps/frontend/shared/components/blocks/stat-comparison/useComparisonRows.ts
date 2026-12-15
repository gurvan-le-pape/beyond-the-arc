// apps/frontend/shared/components/blocks/stat-comparison/useComparisonRows.ts
import { useFormatter, useTranslations } from "next-intl";

import { createStatFormat } from "@/shared/utils/statFormat";

import { getWinner, resolveValue } from "./resolveValue";
import type { StatComparisonProps } from "./types";

/** One stat of a comparison, resolved for both sides. */
export interface ComparisonRow {
  readonly key: string;
  readonly label: string;
  readonly displayA: string | number;
  readonly displayB: string | number;
  readonly numA: number;
  readonly numB: number;
  readonly winner: "A" | "B" | "tie";
  /** When the row's bars start growing: 60ms per row, at most 400ms. */
  readonly delayMs: number;
}

/**
 * Resolves each configured stat for both sides: how it reads, its number,
 * and which side wins.
 *
 * @param props - the two sides and the stat list
 * @param percentageMap - stat key → percentage key, to read "made (pct %)"
 * @returns one row per entry of `config`, in order
 */
export function useComparisonRows(
  {
    sideA,
    sideB,
    config,
  }: Pick<StatComparisonProps, "sideA" | "sideB" | "config">,
  percentageMap?: Record<string, string>,
): ComparisonRow[] {
  const tCommon = useTranslations("common");
  const formatter = useFormatter();
  const { percent } = createStatFormat(formatter);

  return config.map(({ key, label, format, lowerIsBetter }, index) => {
    const options = {
      formatNumber: format ?? ((value: number) => formatter.number(value)),
      formatPercent: percent,
      percentageMap,
      missingLabel: tCommon("notAvailable"),
    };
    const a = resolveValue(sideA, key, options);
    const b = resolveValue(sideB, key, options);
    return {
      key,
      label,
      displayA: a.display,
      displayB: b.display,
      numA: a.numeric,
      numB: b.numeric,
      winner: getWinner(a.numeric, b.numeric, lowerIsBetter),
      delayMs: Math.min(index * 60, 400),
    };
  });
}
