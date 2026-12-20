// apps/frontend/features/shot-chart/utils/overlays/hotspots/hotspotZones.ts
import {
  ARC_Y,
  BASKET_X,
  BASKET_Y,
  COURT_WIDTH,
  HALF_COURT_HEIGHT,
  NO_CHARGE_RADIUS,
  PAINT_HEIGHT,
  PAINT_WIDTH,
  PAINT_X0,
  PAINT_X1,
  THREE_PT_LINE_DIST,
  THREE_PT_RADIUS,
} from "@/features/shot-chart/constants/courtConstants";
import type { ZoneStats } from "@/features/shot-chart/types/ZoneStats";
import type { ShotEvent } from "@/shared/types/ShotEvent";

/*
 * The hotspot zones cut the half court in three rings by distance from the
 * basket (the paint, the two-pointers, the threes), then by direction:
 *
 * - the paint: the restricted area (the no-charge semicircle), then the rest
 *   split by a circle SHORT_PAINT_RADIUS from the basket;
 * - a baseline band below ARC_Y, where the straight part of the three-point
 *   line ends: the corner threes and, inside them, the baseline two-pointers;
 * - above it, a centre column between the two lines from the basket through
 *   the paint's top corners, and a wing on each side, in both rings.
 *
 * `classifyShot` is the only rule that decides a zone. Each zone's outline is
 * built from the same boundaries, so the drawn zones tile the half court with
 * no overlap and no gap, and a shot is always counted in the zone drawn
 * under it.
 */

type Point = [number, number];
type Side = "left" | "right";

export type HotspotZoneKey =
  | "restricted_area"
  | "paint_short"
  | "paint_long"
  | `corner3_${Side}`
  | `mid_baseline_${Side}`
  | `mid_wing_${Side}`
  | "mid_centre"
  | `three_wing_${Side}`
  | "three_top";

export interface HotspotZone {
  key: HotspotZoneKey;
  /** The outline in court metres; a second ring is a hole (drawn even-odd). */
  rings: Point[][];
  /** Where the zone's label sits, in court metres. */
  labelAt: Point;
  /** Which end of the label sits at `labelAt`: a corner pins it to its sideline. */
  labelAnchor: "start" | "middle" | "end";
}

/** The circle, around the basket, that splits the paint in two. */
export const SHORT_PAINT_RADIUS = 3;

const DEG = Math.PI / 180;
/** The paint's top corners seen from the basket: the centre column's edges. */
const CENTRE_ANGLE =
  Math.atan2(PAINT_HEIGHT - BASKET_Y, PAINT_X1 - BASKET_X) / DEG;
/** Where the three-point arc meets its straight corner line. */
const CORNER_ANGLE = Math.asin((ARC_Y - BASKET_Y) / THREE_PT_RADIUS) / DEG;
/** Where the short-paint circle meets the paint's sides. */
const SHORT_PAINT_ANGLE = Math.acos(PAINT_WIDTH / 2 / SHORT_PAINT_RADIUS) / DEG;

// The paint's two zones around the restricted area, by distance (`r`).
const paintZone = (r: number): HotspotZoneKey =>
  r < SHORT_PAINT_RADIUS ? "paint_short" : "paint_long";

// The baseline band below the arc's start: outside the straight corner lines
// is a three, inside them a two.
function baselineZone(x: number, side: Side): HotspotZoneKey {
  const inCorner =
    x < THREE_PT_LINE_DIST || x > COURT_WIDTH - THREE_PT_LINE_DIST;
  return inCorner ? `corner3_${side}` : `mid_baseline_${side}`;
}

// Above the band: the ring by distance, then the centre column or a wing.
function aboveBandZone(r: number, angle: number, side: Side): HotspotZoneKey {
  const inCentre = angle >= CENTRE_ANGLE && angle <= 180 - CENTRE_ANGLE;
  if (r >= THREE_PT_RADIUS)
    return inCentre ? "three_top" : `three_wing_${side}`;
  return inCentre ? "mid_centre" : `mid_wing_${side}`;
}

/**
 * The zone a shot counts in.
 *
 * Angles are measured at the basket, 0° along the baseline to the right; a
 * shot level with or behind the basket counts as 0° or 180°.
 *
 * @param x - court metres from the left sideline
 * @param y - court metres from the baseline
 * @returns the one zone whose outline contains the point
 */
export function classifyShot(x: number, y: number): HotspotZoneKey {
  const r = Math.hypot(x - BASKET_X, y - BASKET_Y);
  const side: Side = x < BASKET_X ? "left" : "right";
  if (r < NO_CHARGE_RADIUS) return "restricted_area";
  if (x >= PAINT_X0 && x <= PAINT_X1 && y <= PAINT_HEIGHT) return paintZone(r);
  if (y < ARC_Y) return baselineZone(x, side);
  const angle = Math.atan2(Math.max(y - BASKET_Y, 0), x - BASKET_X) / DEG;
  return aboveBandZone(r, angle, side);
}

// Points on a circle around the basket, from one angle to another inclusive.
function arc(radius: number, fromDeg: number, toDeg: number): Point[] {
  const steps = Math.max(2, Math.ceil(Math.abs(toDeg - fromDeg) / 3));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (fromDeg + ((toDeg - fromDeg) * i) / steps) * DEG;
    return [BASKET_X + radius * Math.cos(a), BASKET_Y + radius * Math.sin(a)];
  });
}

// Where the left centre-column line crosses height `y`.
const centreLineX = (y: number) =>
  BASKET_X - (y - BASKET_Y) / Math.tan(CENTRE_ANGLE * DEG);

const mirror = (ring: Point[]): Point[] =>
  ring.map(([x, y]) => [COURT_WIDTH - x, y]);

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// Area-weighted centroid of a ring (shoelace formula).
function centroid(ring: Point[]): Point {
  let area = 0;
  let cx = 0;
  let cy = 0;
  ring.forEach(([x0, y0], i) => {
    // The index wraps within the ring: the last vertex pairs with the first.
    const [x1, y1] = ring[(i + 1) % ring.length] as Point;
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  });
  return [cx / (3 * area), cy / (3 * area)];
}

/** The left-hand outlines; the right-hand ones are their mirror images. */
const LEFT = {
  corner3: rect(0, 0, THREE_PT_LINE_DIST, ARC_Y),
  midBaseline: rect(THREE_PT_LINE_DIST, 0, PAINT_X0, ARC_Y),
  midWing: [
    [THREE_PT_LINE_DIST, ARC_Y],
    [PAINT_X0, ARC_Y],
    [PAINT_X0, PAINT_HEIGHT],
    ...arc(THREE_PT_RADIUS, 180 - CENTRE_ANGLE, 180 - CORNER_ANGLE),
  ] as Point[],
  threeWing: [
    [0, ARC_Y],
    ...arc(THREE_PT_RADIUS, 180 - CORNER_ANGLE, 180 - CENTRE_ANGLE),
    [centreLineX(HALF_COURT_HEIGHT), HALF_COURT_HEIGHT],
    [0, HALF_COURT_HEIGHT],
  ] as Point[],
};

const sided = (
  name: "corner3" | "mid_baseline" | "mid_wing" | "three_wing",
  ring: Point[],
  label?: (side: Side) => Pick<HotspotZone, "labelAt" | "labelAnchor">,
): HotspotZone[] =>
  (["left", "right"] as const).map((side) => {
    const outline = side === "left" ? ring : mirror(ring);
    return {
      key: `${name}_${side}` as const,
      rings: [outline],
      ...(label?.(side) ?? {
        labelAt: centroid(outline),
        labelAnchor: "middle",
      }),
    };
  });

const centred = (
  key: HotspotZoneKey,
  rings: [Point[], ...Point[][]],
  labelAt: Point = centroid(rings[0]),
): HotspotZone => ({ key, rings, labelAt, labelAnchor: "middle" });

/**
 * Every hotspot zone. They tile the half court, so their order only sets the
 * order of the SVG elements.
 */
export const HOTSPOT_ZONES: readonly HotspotZone[] = [
  centred(
    "restricted_area",
    [arc(NO_CHARGE_RADIUS, 0, 360)],
    [BASKET_X, (BASKET_Y - NO_CHARGE_RADIUS + BASKET_Y) / 2],
  ),
  centred(
    "paint_short",
    [
      [
        [PAINT_X0, 0],
        [PAINT_X1, 0],
        ...arc(SHORT_PAINT_RADIUS, SHORT_PAINT_ANGLE, 180 - SHORT_PAINT_ANGLE),
      ],
      arc(NO_CHARGE_RADIUS, 0, 360),
    ],
    [
      BASKET_X,
      (BASKET_Y + NO_CHARGE_RADIUS + BASKET_Y + SHORT_PAINT_RADIUS) / 2,
    ],
  ),
  centred(
    "paint_long",
    [
      [
        ...arc(SHORT_PAINT_RADIUS, 180 - SHORT_PAINT_ANGLE, SHORT_PAINT_ANGLE),
        [PAINT_X1, PAINT_HEIGHT],
        [PAINT_X0, PAINT_HEIGHT],
      ],
    ],
    // Its centroid sits low, in the U around the circle; centre it above.
    [BASKET_X, (BASKET_Y + SHORT_PAINT_RADIUS + PAINT_HEIGHT) / 2],
  ),
  ...sided("mid_baseline", LEFT.midBaseline),
  ...sided("mid_wing", LEFT.midWing),
  centred("mid_centre", [
    [
      [PAINT_X0, PAINT_HEIGHT],
      [PAINT_X1, PAINT_HEIGHT],
      ...arc(THREE_PT_RADIUS, CENTRE_ANGLE, 180 - CENTRE_ANGLE),
    ],
  ]),
  ...sided("corner3", LEFT.corner3, (side) => ({
    labelAt: [side === "left" ? 0 : COURT_WIDTH, ARC_Y / 2],
    labelAnchor: side === "left" ? "start" : "end",
  })),
  ...sided("three_wing", LEFT.threeWing),
  centred("three_top", [
    [
      ...arc(THREE_PT_RADIUS, CENTRE_ANGLE, 180 - CENTRE_ANGLE),
      [centreLineX(HALF_COURT_HEIGHT), HALF_COURT_HEIGHT],
      [COURT_WIDTH - centreLineX(HALF_COURT_HEIGHT), HALF_COURT_HEIGHT],
    ],
  ]),
];

export interface HotspotBins {
  stats: Record<HotspotZoneKey, ZoneStats>;
  /** The busiest zone's total, at least 1: the top of the colour scale. */
  maxTotal: number;
}

/**
 * Counts each shot in the one zone {@link classifyShot} gives it.
 *
 * @param shots - the shots to count
 * @returns made/missed/total and FG% for every zone (zeros and a `null` FG% where no shot landed) and the busiest zone's total
 */
export function binHotspots(shots: ShotEvent[]): HotspotBins {
  const stats = Object.fromEntries(
    HOTSPOT_ZONES.map((zone) => [
      zone.key,
      { made: 0, missed: 0, total: 0, fg: null },
    ]),
  ) as Record<HotspotZoneKey, ZoneStats>;
  for (const shot of shots) {
    const zone = stats[classifyShot(shot.x, shot.y)];
    zone.total++;
    if (shot.made) zone.made++;
    else zone.missed++;
  }
  for (const zone of Object.values(stats)) {
    if (zone.total > 0) zone.fg = Math.round((zone.made / zone.total) * 100);
  }
  const maxTotal = Math.max(1, ...Object.values(stats).map((s) => s.total));
  return { stats, maxTotal };
}
