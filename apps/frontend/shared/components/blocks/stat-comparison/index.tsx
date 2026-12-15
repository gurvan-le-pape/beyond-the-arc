// apps/frontend/shared/components/blocks/stat-comparison/index.tsx
"use client";

import { DualRow } from "./DualRow";
import { MirroredRow } from "./MirroredRow";
import { SideLabels } from "./SideLabels";
import type { StatComparisonProps } from "./types";
import { useComparisonRows } from "./useComparisonRows";

interface DualStatComparisonProps extends StatComparisonProps {
  /**
   * Stat key → percentage key, e.g. `{ fieldGoals: "fieldGoalPercentage" }`.
   * The stat then reads "made (pct %)": the mapped value is out of 100, and
   * the locale places the percent sign. A null percentage shows the stat
   * alone.
   */
  readonly percentageMap?: Record<string, string>;
}

/**
 * Two stat lines compared row by row, for two halves of one whole (the teams
 * in a match): both values on one line around the label, over one split bar,
 * the leading value in heading weight. Capped at a reading width, since a
 * split bar stretched across a wide page shows nothing more.
 *
 * Bars grow from empty on first paint, row by row. Which stats appear, their
 * labels, how their numbers read and which direction wins are the caller's
 * `config`.
 */
export function DualStatComparison({
  labelA,
  labelB,
  percentageMap,
  ...sides
}: DualStatComparisonProps) {
  const rows = useComparisonRows(sides, percentageMap);

  return (
    <div className="w-full max-w-2xl mx-auto">
      <SideLabels labelA={labelA} labelB={labelB} />
      <div className="space-y-4">
        {rows.map((row) => (
          <DualRow key={row.key} row={row} />
        ))}
      </div>
    </div>
  );
}

/**
 * Two stat lines compared row by row, for two independent sides (two
 * players' careers): two bars grow inward from a centre dot and the winner
 * is coloured, with a pill beneath its value.
 *
 * Bars grow from empty on first paint, row by row. Which stats appear, their
 * labels, how their numbers read and which direction wins are the caller's
 * `config`.
 */
export function MirroredStatComparison({
  labelA,
  labelB,
  ...sides
}: StatComparisonProps) {
  const rows = useComparisonRows(sides);

  return (
    <div className="w-full">
      <SideLabels labelA={labelA} labelB={labelB} />
      <div className="space-y-4">
        {rows.map((row) => (
          <MirroredRow key={row.key} row={row} />
        ))}
      </div>
    </div>
  );
}
