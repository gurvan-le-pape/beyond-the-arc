// src/frontend/features/shot-chart/utils/overlays/hotspots/hotspotZones.spec.ts
import { describe, expect, it } from "vitest";

import {
  ARC_Y,
  BASKET_X,
  BASKET_Y,
  COURT_WIDTH,
  HALF_COURT_HEIGHT,
  NO_CHARGE_RADIUS,
  PAINT_HEIGHT,
  PAINT_X0,
  THREE_PT_RADIUS,
} from "@/features/shot-chart/constants/courtConstants";

import {
  binHotspots,
  classifyShot,
  HOTSPOT_ZONES,
  type HotspotZone,
  SHORT_PAINT_RADIUS,
} from "./hotspotZones";

/**
 * Each zone's bounding box. Most of the grid's points fall outside all but one
 * or two of them, and the arcs are drawn as many short chords, so checking the
 * box first spares most of the polygon walks that made the grid test slow.
 */
const ZONE_BOXES = new Map(
  HOTSPOT_ZONES.map((zone) => {
    const points = zone.rings.flat();
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return [
      zone.key,
      {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      },
    ];
  }),
);

/** Even-odd point-in-polygon over all of a zone's rings, as SVG fills it. */
function drawnOver(zone: HotspotZone, x: number, y: number) {
  const box = ZONE_BOXES.get(zone.key);
  if (box && (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY)) {
    return false;
  }
  let inside = false;
  for (const ring of zone.rings) {
    ring.forEach(([x1, y1], i) => {
      const [x2, y2] = ring[(i + ring.length - 1) % ring.length];
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
        inside = !inside;
      }
    });
  }
  return inside;
}

/** Within 1 cm of a circle, a drawn arc (straight chords) may differ from the rule. */
const nearCircle = (x: number, y: number) => {
  const r = Math.hypot(x - BASKET_X, y - BASKET_Y);
  return [NO_CHARGE_RADIUS, SHORT_PAINT_RADIUS, THREE_PT_RADIUS].some(
    (radius) => Math.abs(r - radius) < 0.01,
  );
};

describe("classifyShot", () => {
  it.each([
    ["at the rim", BASKET_X, BASKET_Y + 0.5, "restricted_area"],
    ["a short paint shot", BASKET_X + 1.5, BASKET_Y + 1.2, "paint_short"],
    ["a paint shot past 3 m", BASKET_X - 1, 5.2, "paint_long"],
    ["the left corner three", 0.4, 1.5, "corner3_left"],
    ["the right corner three", 14.6, 1.5, "corner3_right"],
    ["a baseline two on the left", 3, 1.5, "mid_baseline_left"],
    ["a baseline two on the right", 12, 2.5, "mid_baseline_right"],
    ["a left wing two", 3, 5, "mid_wing_left"],
    ["a right wing two", 12, 4, "mid_wing_right"],
    ["a two straight on, above the paint", BASKET_X, 7, "mid_centre"],
    ["a left wing three", 1, 6, "three_wing_left"],
    ["a right wing three", 13.5, 7, "three_wing_right"],
    ["a three straight on", BASKET_X, 9, "three_top"],
    ["a heave from half court", BASKET_X, 13.5, "three_top"],
  ] as const)("puts %s in %s", (_, x, y, key) => {
    expect(classifyShot(x, y)).toBe(key);
  });

  it("follows the straight corner line, not the arc, below the arc's start", () => {
    // 6.77 m from the basket, but inside the straight part of the line: a two.
    const x = 0.92;
    expect(Math.hypot(x - BASKET_X, 0 - BASKET_Y)).toBeGreaterThan(
      THREE_PT_RADIUS,
    );
    expect(classifyShot(x, 0)).toBe("mid_baseline_left");
  });

  it("starts the baseline band's top at the arc's start", () => {
    expect(classifyShot(3, ARC_Y - 0.01)).toBe("mid_baseline_left");
    expect(classifyShot(3, ARC_Y + 0.01)).toBe("mid_wing_left");
  });

  it("bounds the centre column by the line through the paint's top corner", () => {
    // Along the line from the basket through the left top corner, scaled out.
    const along = (t: number) =>
      [
        BASKET_X + (PAINT_X0 - BASKET_X) * t,
        BASKET_Y + (PAINT_HEIGHT - BASKET_Y) * t,
      ] as const;
    const [x, y] = along(1.3);
    expect(classifyShot(x + 0.02, y)).toBe("mid_centre");
    expect(classifyShot(x - 0.02, y)).toBe("mid_wing_left");
  });
});

describe("HOTSPOT_ZONES", () => {
  it("lists thirteen zones, each once", () => {
    const keys = HOTSPOT_ZONES.map((z) => z.key);
    expect(new Set(keys).size).toBe(13);
    expect(keys).toHaveLength(13);
  });

  it("draws exactly the zone the rule picks, everywhere on the half court", () => {
    const mismatches: string[] = [];
    for (let x = 0.025; x < COURT_WIDTH; x += 0.05) {
      for (let y = 0.025; y < HALF_COURT_HEIGHT; y += 0.05) {
        const drawn = HOTSPOT_ZONES.filter((z) => drawnOver(z, x, y));
        const ok = drawn.length === 1 && drawn[0].key === classifyShot(x, y);
        if (!ok && !nearCircle(x, y)) {
          mismatches.push(
            `(${x.toFixed(3)}, ${y.toFixed(3)}): drawn ${drawn.map((z) => z.key).join("+") || "none"}, counted ${classifyShot(x, y)}`,
          );
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it("places each label inside its own zone", () => {
    for (const zone of HOTSPOT_ZONES) {
      expect(classifyShot(...zone.labelAt)).toBe(zone.key);
    }
  });

  it("pins the corner labels to their sidelines", () => {
    const anchor = (key: string) =>
      HOTSPOT_ZONES.find((z) => z.key === key)?.labelAnchor;
    expect(anchor("corner3_left")).toBe("start");
    expect(anchor("corner3_right")).toBe("end");
    expect(anchor("three_top")).toBe("middle");
  });
});

describe("binHotspots", () => {
  it("counts each shot once and tops the scale at the busiest zone", () => {
    const wingTwo = { x: 3, y: 5 };
    const topThree = { x: BASKET_X, y: 9 };
    const { stats, maxTotal } = binHotspots([
      { ...wingTwo, made: true },
      { ...wingTwo, made: false },
      { ...wingTwo, made: false },
      { ...topThree, made: true },
    ]);

    expect(maxTotal).toBe(3);
    expect(stats.mid_wing_left).toEqual({
      made: 1,
      missed: 2,
      total: 3,
      fg: 33,
    });
    expect(stats.three_top).toEqual({
      made: 1,
      missed: 0,
      total: 1,
      fg: 100,
    });
    const counted = Object.values(stats).reduce((n, s) => n + s.total, 0);
    expect(counted).toBe(4);
  });

  it("has a top of 1 and every zone at zero with no shots", () => {
    const { stats, maxTotal } = binHotspots([]);

    expect(maxTotal).toBe(1);
    expect(Object.keys(stats)).toHaveLength(HOTSPOT_ZONES.length);
    expect(Object.values(stats).every((s) => s.total === 0)).toBe(true);
    expect(Object.values(stats).every((s) => s.fg === null)).toBe(true);
  });
});
