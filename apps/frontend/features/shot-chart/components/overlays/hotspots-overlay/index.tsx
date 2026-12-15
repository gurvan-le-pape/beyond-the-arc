// apps/frontend/features/shot-chart/components/overlays/hotspots-overlay/index.tsx
"use client";

import { scaleSequential } from "d3-scale";
import { useMemo, useState } from "react";

import { SHOT_COLOR_SCALE } from "@/features/shot-chart/constants/colorScales";
import type { ZoneStats } from "@/features/shot-chart/types/ZoneStats";
import {
  HOTSPOT_ZONES,
  type HotspotZoneKey,
} from "@/features/shot-chart/utils/overlays/hotspots/hotspotZones";

import { HotspotZoneShape } from "./HotspotZoneShape";
import { TooltipContent, type TooltipState } from "./TooltipContent";

interface HotspotsOverlayProps {
  /** Each zone's made, missed, total and FG%, from `binHotspots`. */
  readonly stats: Record<HotspotZoneKey, ZoneStats>;
  readonly xScale: (x: number) => number;
  readonly yScale: (y: number) => number;
  readonly svgWidth: number;
  /** The busiest zone's total, the top of the colour domain (`binHotspots`). */
  readonly maxTotal: number;
}

/**
 * The hotspots view: every zone in {@link HOTSPOT_ZONES}, which together
 * cover the half court.
 *
 * Colour encodes **volume, not accuracy**: a zone is shaded by its total
 * attempts, so ten makes and ten misses shade identically. A zone with no
 * shots still renders, fainter, so the court's zone map has no holes. The
 * stats and the colour domain's top come from the parent, which bins the
 * shots once and hands the same top to the legend outside the SVG.
 */
export function HotspotsOverlay({
  stats,
  xScale,
  yScale,
  svgWidth,
  maxTotal,
}: HotspotsOverlayProps) {
  const zoneColorScale = useMemo(
    () => scaleSequential(SHOT_COLOR_SCALE).domain([0, maxTotal]),
    [maxTotal],
  );

  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  return (
    <g>
      {HOTSPOT_ZONES.map((zone) => {
        const zoneStats = stats[zone.key];
        return (
          <HotspotZoneShape
            key={zone.key}
            zone={zone}
            stats={zoneStats}
            xScale={xScale}
            yScale={yScale}
            fill={zoneColorScale(zoneStats.total)}
            fillOpacity={zoneStats.total > 0 ? 0.7 : 0.18}
            svgWidth={svgWidth}
            onMouseMove={(e) =>
              setTooltip({ x: e.clientX, y: e.clientY, stats: zoneStats })
            }
            onMouseLeave={() => setTooltip(null)}
          />
        );
      })}

      {tooltip && <TooltipContent tooltip={tooltip} />}
    </g>
  );
}
