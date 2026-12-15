// apps/frontend/features/shot-chart/components/overlays/hotspots-overlay/TooltipContent.tsx
import { useFormatter, useTranslations } from "next-intl";
import { createPortal } from "react-dom";

import type { ZoneStats } from "@/features/shot-chart/types/ZoneStats";
import { getTooltipPosition } from "@/features/shot-chart/utils/getTooltipPosition";
import { createStatFormat } from "@/shared/utils/statFormat";

/** A hovered zone and where the cursor is, in viewport pixels. */
export interface TooltipState {
  x: number;
  y: number;
  stats: ZoneStats;
}

interface TooltipContentProps {
  readonly tooltip: TooltipState;
}

/**
 * The hover tooltip for a zone, portaled to `document.body` so it escapes
 * the SVG: fixed at the cursor and non-interactive.
 */
export function TooltipContent({ tooltip }: TooltipContentProps) {
  const t = useTranslations("common");
  const tShotChart = useTranslations("shotChart");
  const { percent } = createStatFormat(useFormatter());
  const { left, top } = getTooltipPosition(tooltip.x, tooltip.y);
  const { total, made, missed, fg } = tooltip.stats;
  const rows = [
    [tShotChart("total"), total],
    [tShotChart("madeLabel"), made],
    [tShotChart("missedLabel"), missed],
    [tShotChart("fgPercent"), fg === null ? "-" : percent(fg)],
  ] as const;

  return createPortal(
    <div
      role="tooltip"
      className="fixed z-tooltip pointer-events-none max-w-[220px] whitespace-nowrap surface-raised border border-divide rounded-md shadow-card-hover px-3.5 py-2 text-sm text-text-body tabular-nums"
      style={{ left, top }}
    >
      {rows.map(([label, value]) => (
        <div key={label}>
          <span className="font-semibold text-text-heading">
            {t("withColon", { label })}
          </span>{" "}
          {value}
        </div>
      ))}
    </div>,
    globalThis.document.body,
  );
}
