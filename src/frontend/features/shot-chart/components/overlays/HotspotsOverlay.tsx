// src/frontend/features/shot-chart/components/overlays/HotspotsOverlay.tsx
"use client";

import { scaleSequential } from "d3-scale";
import { interpolateYlOrRd } from "d3-scale-chromatic";
import type React from "react";
import { useMemo, useState } from "react";

import type { ZoneStats } from "@/features/shot-chart/types";
import { HOTSPOT_ZONES } from "@/features/shot-chart/utils";

import { ShotFilter } from "../../constants";
import { PolygonZone } from "./hotspots/zones/PolygonZone";
import { RectZone } from "./hotspots/zones/RectZone";
import { TooltipContent } from "./TooltipContent";

interface HotspotsOverlayProps {
  /** Each zone's made, missed and total, from `binHotspots`. */
  readonly stats: Record<string, ZoneStats>;
  readonly xScale: (x: number) => number;
  readonly yScale: (y: number) => number;
  readonly colorScale?: (t: number) => string;
  readonly svgWidth: number;
  /** The busiest zone's total, the top of the colour domain (`binHotspots`). */
  readonly maxTotal: number;
}

/**
 * The hotspots view: every zone on the court, in {@link HOTSPOT_ZONES} order.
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
  colorScale,
  svgWidth,
  maxTotal,
}: HotspotsOverlayProps) {
  const colorFn = colorScale || interpolateYlOrRd;

  const zoneColorScale = useMemo(
    () => scaleSequential(colorFn).domain([0, maxTotal]),
    [colorFn, maxTotal],
  );

  const [tooltip, setTooltip] = useState<any>(null);

  const handleZoneHover = (
    zoneKey: string,
    zoneStats: ZoneStats,
    e: React.MouseEvent,
  ) => {
    setTooltip({
      x: e.clientX,
      y: e.clientY,
      made: zoneStats.made,
      missed: zoneStats.missed,
      total: zoneStats.total,
      fg:
        zoneStats.total > 0
          ? Math.round((zoneStats.made / zoneStats.total) * 100)
          : null,
      zone: { key: zoneKey, label: zoneKey },
    });
  };

  return (
    <g>
      {HOTSPOT_ZONES.map((zone) => {
        const ZoneShape = zone.shape === "rect" ? RectZone : PolygonZone;
        const zoneStats = stats[zone.key];
        return (
          <ZoneShape
            key={zone.key}
            zone={zone}
            stats={zoneStats}
            xScale={xScale}
            yScale={yScale}
            fill={zoneColorScale(zoneStats.total)}
            fillOpacity={zoneStats.total > 0 ? 0.7 : 0.18}
            strokeWidth={1}
            svgWidth={svgWidth}
            onMouseMove={(e) => handleZoneHover(zone.key, zoneStats, e)}
            onMouseLeave={() => setTooltip(null)}
          />
        );
      })}

      {tooltip &&
        typeof globalThis.window === "object" &&
        globalThis.window &&
        typeof globalThis.document === "object" &&
        globalThis.document && (
          <TooltipContent tooltip={tooltip} shotFilter={ShotFilter.ALL} />
        )}
    </g>
  );
}
