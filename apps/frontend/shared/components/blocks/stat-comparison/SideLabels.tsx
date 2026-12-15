// apps/frontend/shared/components/blocks/stat-comparison/SideLabels.tsx
import { cn } from "@/shared/utils/cn";

import { SIDE_CLASSES } from "./sideClasses";

interface SideLabelsProps {
  readonly labelA: string;
  readonly labelB: string;
}

/** The two sides' names above a comparison, each in its side's colour. */
export function SideLabels({ labelA, labelB }: SideLabelsProps) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center mb-5 px-1">
      <span
        className={cn(
          "text-end text-xs font-semibold uppercase tracking-wider",
          SIDE_CLASSES.A.text,
        )}
      >
        {labelA}
      </span>
      <span className="w-1.5" />
      <span
        className={cn(
          "text-start text-xs font-semibold uppercase tracking-wider",
          SIDE_CLASSES.B.text,
        )}
      >
        {labelB}
      </span>
    </div>
  );
}
