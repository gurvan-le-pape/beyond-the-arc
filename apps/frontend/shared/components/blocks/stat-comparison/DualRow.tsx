// apps/frontend/shared/components/blocks/stat-comparison/DualRow.tsx
import { Text } from "@/shared/components/typography/Text";
import { cn } from "@/shared/utils/cn";

import { DualBar } from "./DualBar";
import type { ComparisonRow } from "./useComparisonRows";

const VALUE_CLASS =
  "inline-block text-sm tabular-nums transition-colors duration-300";

interface DualRowProps {
  readonly row: ComparisonRow;
}

/**
 * Both values on one line around the label, over one split bar whose halves
 * are each side's share of the total. The leading value is set in heading
 * weight, the other quieter; on a tie both lead.
 */
export function DualRow({ row }: DualRowProps) {
  const { label, displayA, displayB, numA, numB, winner, delayMs } = row;
  const total = numA + numB;
  const fillA = total > 0 ? (numA / total) * 100 : 50;
  const fillB = total > 0 ? (numB / total) * 100 : 50;
  const leading = (side: "A" | "B") =>
    winner === side || winner === "tie"
      ? "text-text-heading font-bold"
      : "text-text-secondary font-medium";

  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-3 mb-1.5">
        <div className="text-left">
          <span className={cn(VALUE_CLASS, leading("A"))}>{displayA}</span>
        </div>
        <Text variant="overline" className="text-center">
          {label}
        </Text>
        <div className="text-right">
          <span className={cn(VALUE_CLASS, leading("B"))}>{displayB}</span>
        </div>
      </div>
      <DualBar fillA={fillA} fillB={fillB} delayMs={delayMs} />
    </div>
  );
}
