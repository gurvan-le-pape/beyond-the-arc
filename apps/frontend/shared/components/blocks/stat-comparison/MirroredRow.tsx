// apps/frontend/shared/components/blocks/stat-comparison/MirroredRow.tsx
import { Text } from "@/shared/components/typography/Text";

import { MirroredBars } from "./MirroredBars";
import { MirroredValue } from "./MirroredValue";
import type { ComparisonRow } from "./useComparisonRows";

interface MirroredRowProps {
  readonly row: ComparisonRow;
}

/**
 * The label above two bars growing inward to a centre dot, each the side's
 * share of the larger value, with the values at the outer ends.
 */
export function MirroredRow({ row }: MirroredRowProps) {
  const { label, displayA, displayB, numA, numB, winner, delayMs } = row;
  const max = Math.max(numA, numB, 0.001);

  return (
    <div>
      <Text variant="overline" className="mb-2 block text-center">
        {label}
      </Text>
      <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2">
        <MirroredValue
          value={displayA}
          side="A"
          won={winner === "A"}
          delayMs={delayMs}
          align="right"
        />
        <MirroredBars
          fillA={(numA / max) * 100}
          fillB={(numB / max) * 100}
          delayMs={delayMs}
        />
        <MirroredValue
          value={displayB}
          side="B"
          won={winner === "B"}
          delayMs={delayMs}
          align="left"
        />
      </div>
    </div>
  );
}
