// src/frontend/features/shot-chart/components/overlays/TooltipContent.tsx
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
      className="shotchart-tooltip"
      style={{
        position: "fixed",
        left,
        top,
        background: "rgba(30,30,30,0.97)",
        color: "#fff",
        borderRadius: 8,
        padding: "8px 14px",
        fontSize: 15,
        pointerEvents: "none",
        zIndex: 2147483647,
        boxShadow: "0 2px 12px rgba(0,0,0,0.25)",
        maxWidth: 220,
        whiteSpace: "nowrap",
      }}
    >
      {rows.map(([label, value]) => (
        <div key={label}>
          <b>{t("withColon", { label })}</b> {value}
        </div>
      ))}
    </div>,
    globalThis.document.body,
  );
}
