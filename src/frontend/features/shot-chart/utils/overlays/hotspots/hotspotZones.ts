// src/frontend/features/shot-chart/utils/overlays/hotspots/hotspotZones.ts
import type { ZoneStats } from "@/features/shot-chart/types";
import type { ShotEvent } from "@/shared/types";

import { binShotsByZones } from "./binShotsByZones";
import { getAboveWingZones } from "./zones/shotZonesAboveWing";
import { getApexStripeZone } from "./zones/shotZonesApexStripe";
import { getArcZones } from "./zones/shotZonesArc";
import { getArcApexSidelineZones } from "./zones/shotZonesArcApexSideline";
import { getCorner3Zones } from "./zones/shotZonesCorner3";
import { getPaintZones } from "./zones/shotZonesPaint";
import { getTopKeyZone } from "./zones/shotZonesTopKey";
import { getWingZones } from "./zones/shotZonesWing";

/** How a zone is drawn: from its bounding box, or from its polygon. */
type ZoneShape = "rect" | "polygon";

const drawnAs = <Z>(zones: Z[], shape: ZoneShape) =>
  zones.map((zone) => ({ ...zone, shape }));

/**
 * Every hotspot zone, in draw order: later zones paint over earlier ones.
 * Corner threes come last because a corner zone is narrower than its label,
 * which runs into the wing beside it and would sit under the wing's fill if
 * drawn earlier.
 *
 * The same order decides a shot on an edge two zones share: it counts in the
 * first of them only (see {@link binHotspots}).
 */
export const HOTSPOT_ZONES = [
  ...drawnAs(getPaintZones(), "rect"),
  ...drawnAs(getArcZones(), "polygon"),
  ...drawnAs(getArcApexSidelineZones(), "polygon"),
  ...drawnAs(getAboveWingZones(), "polygon"),
  ...drawnAs(getWingZones(), "rect"),
  ...drawnAs(getApexStripeZone(), "polygon"),
  ...drawnAs(getTopKeyZone(), "polygon"),
  ...drawnAs(getCorner3Zones(), "rect"),
];

/** A chart's shots binned into the hotspot zones. */
export interface HotspotBins {
  /** Made, missed and total per zone key; every zone is present. */
  stats: Record<string, ZoneStats>;
  /**
   * The busiest zone's total, never below 1 so an empty chart still has a
   * colour domain: the top of the scale shared by the zones and the legend.
   */
  maxTotal: number;
}

/**
 * Bins a chart's shots into {@link HOTSPOT_ZONES}, once for the whole court,
 * so each shot counts in exactly one zone and the colour scale's top is the
 * total of a zone that is drawn.
 *
 * @param shots - the shots on the chart
 * @returns each zone's stats and the busiest zone's total
 */
export function binHotspots(shots: ShotEvent[]): HotspotBins {
  const stats = binShotsByZones(shots, HOTSPOT_ZONES);
  const maxTotal = Math.max(1, ...Object.values(stats).map((s) => s.total));
  return { stats, maxTotal };
}
