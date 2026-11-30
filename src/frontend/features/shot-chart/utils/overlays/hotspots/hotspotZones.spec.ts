// src/frontend/features/shot-chart/utils/overlays/hotspots/hotspotZones.spec.ts
import { describe, expect, it } from "vitest";

import { PAINT_HEIGHT, PAINT_X0 } from "@/features/shot-chart/constants";

import { binHotspots, HOTSPOT_ZONES } from "./hotspotZones";

const zone = (key: string) => {
  const found = HOTSPOT_ZONES.find((z) => z.key === key);
  if (!found) throw new Error(`no zone ${key}`);
  return found;
};

describe("HOTSPOT_ZONES", () => {
  it("lists every zone once", () => {
    const keys = HOTSPOT_ZONES.map((z) => z.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(16);
  });

  it("draws the corner threes last, over the wings", () => {
    expect(HOTSPOT_ZONES.slice(-2).map((z) => z.key)).toEqual([
      "corner3_left",
      "corner3_right",
    ]);
  });

  it("tags each zone with how it is drawn", () => {
    expect(zone("paint_0_0").shape).toBe("rect");
    expect(zone("wing_left").shape).toBe("rect");
    expect(zone("arc_left").shape).toBe("polygon");
    expect(zone("top_key_3").shape).toBe("polygon");
  });
});

describe("binHotspots", () => {
  it("gives the busiest zone's total as the top of the scale", () => {
    const inArc = { x: 3.5, y: 7.0 };
    const inTopKey = { x: 7.5, y: 8.0 };
    const { stats, maxTotal } = binHotspots([
      { ...inArc, made: true },
      { ...inArc, made: false },
      { ...inArc, made: false },
      { ...inTopKey, made: true },
    ]);

    expect(maxTotal).toBe(3);
    expect(stats.arc_left).toEqual({ made: 1, missed: 2, total: 3 });
    expect(stats.top_key_3).toEqual({ made: 1, missed: 0, total: 1 });
  });

  it("has a top of 1 and every zone at zero with no shots", () => {
    const { stats, maxTotal } = binHotspots([]);

    expect(maxTotal).toBe(1);
    expect(Object.keys(stats)).toHaveLength(HOTSPOT_ZONES.length);
    expect(Object.values(stats).every((s) => s.total === 0)).toBe(true);
  });

  it("counts a shot on an edge two zones share in the first of them only", () => {
    // On the paint's left edge at the top of the paint: inside both the
    // paint's corner zone and the left above-wing zone.
    const edge = { x: PAINT_X0, y: PAINT_HEIGHT - 0.5, made: true };
    const sharing = HOTSPOT_ZONES.filter((z) => z.contains(edge.x, edge.y));
    expect(sharing.length).toBeGreaterThan(1);

    const { stats } = binHotspots([edge]);
    const counted = Object.values(stats).reduce((n, s) => n + s.total, 0);

    expect(counted).toBe(1);
    expect(stats[sharing[0].key].total).toBe(1);
  });
});
