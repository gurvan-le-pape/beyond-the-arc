// apps/frontend/features/shot-chart/components/overlays/hotspots-overlay/HotspotZoneShape.tsx
import type React from "react";

import { COURT_COLOURS } from "@/features/shot-chart/constants/courtConstants";
import type { ZoneStats } from "@/features/shot-chart/types/ZoneStats";
import type { HotspotZone } from "@/features/shot-chart/utils/overlays/hotspots/hotspotZones";

import { ZoneStatLabel } from "./ZoneStatLabel";

/** Gap between a sideline and a label pinned to it, in pixels. */
const LABEL_SIDELINE_INSET = 4;

interface HotspotZoneShapeProps {
  readonly zone: HotspotZone;
  readonly stats: ZoneStats;
  readonly xScale: (x: number) => number;
  readonly yScale: (y: number) => number;
  readonly fill: string;
  readonly fillOpacity: number;
  readonly svgWidth: number;
  readonly onMouseMove: (e: React.MouseEvent<SVGPathElement>) => void;
  readonly onMouseLeave: () => void;
}

/**
 * One hotspot zone: its outline, shaded, and its FG% label.
 *
 * The outline is one path in court metres run through the scales; a zone
 * with a hole (the short paint around the restricted area) has a second
 * ring, cut out by the even-odd fill rule.
 */
export function HotspotZoneShape({
  zone,
  stats,
  xScale,
  yScale,
  fill,
  fillOpacity,
  svgWidth,
  onMouseMove,
  onMouseLeave,
}: HotspotZoneShapeProps) {
  const d = zone.rings
    .map((ring) => {
      const points = ring.map(([x, y]) => `${xScale(x)},${yScale(y)}`);
      return `M${points.join("L")}Z`;
    })
    .join("");
  const inset = {
    start: LABEL_SIDELINE_INSET,
    middle: 0,
    end: -LABEL_SIDELINE_INSET,
  };

  return (
    <g>
      <path
        d={d}
        fillRule="evenodd"
        fill={fill}
        fillOpacity={fillOpacity}
        strokeWidth={1}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        style={{ cursor: "pointer", stroke: COURT_COLOURS.line }}
      />
      <ZoneStatLabel
        x={xScale(zone.labelAt[0]) + inset[zone.labelAnchor]}
        y={yScale(zone.labelAt[1])}
        anchor={zone.labelAnchor}
        fg={stats.fg}
        svgWidth={svgWidth}
      />
    </g>
  );
}
