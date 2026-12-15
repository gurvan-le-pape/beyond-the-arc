// apps/frontend/features/shot-chart/components/overlays/hotspots-overlay/ZoneStatLabel.tsx
import { useFormatter } from "next-intl";

import { createStatFormat } from "@/shared/utils/statFormat";

interface ZoneStatLabelProps {
  readonly x: number;
  readonly y: number;
  /** The zone's FG%; a zone with no shots (`null`) gets no label. */
  readonly fg: number | null;
  readonly svgWidth: number;
  /** Which end of the text sits at `x`; centred unless the zone pins it. */
  readonly anchor?: "start" | "middle" | "end";
}

/**
 * A zone's FG%, centred on `(x, y)`. The font scales with the court so the
 * label keeps its size relative to the zones at any width, with 11px as the
 * floor for legibility.
 */
export function ZoneStatLabel({
  x,
  y,
  fg,
  svgWidth,
  anchor = "middle",
}: ZoneStatLabelProps) {
  const { percent } = createStatFormat(useFormatter());
  if (fg === null) return null;

  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline="middle"
      style={{ fontSize: `${Math.max(11, svgWidth / 40)}px` }}
      className="fill-court-label stroke-court-floor"
      strokeWidth={3}
      paintOrder="stroke"
      strokeLinejoin="round"
      pointerEvents="none"
    >
      {percent(fg)}
    </text>
  );
}
