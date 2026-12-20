// apps/backend/common/constants/event-types.spec.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MADE_SHOT_TYPES, THREE_POINT_SHOT_TYPES } from "./event-types";

/** The scheduler's `MADE_SHOTS`, type to points, read from its source. */
function schedulerMadeShotPoints(): Map<string, number> {
  const source = readFileSync(
    join(__dirname, "../../../../apps/scheduler/event_rules.py"),
    "utf8",
  );
  const block = source.slice(source.indexOf("MADE_SHOTS = {"));
  return new Map(
    [
      ...block
        .slice(0, block.indexOf("\n}"))
        .matchAll(/^\s+"([^"]+)": \("[a-z_]+", (\d)\)/gm),
    ].map(([, type, points]) => [type!, Number(points)]),
  );
}

/** The keys of the scheduler's `MADE_SHOTS`. */
function schedulerMadeShots(): string[] {
  return [...schedulerMadeShotPoints().keys()];
}

describe("MADE_SHOT_TYPES", () => {
  it("is the set of made shots the scheduler scores", () => {
    const scheduler = schedulerMadeShots();
    expect(scheduler).toHaveLength(9);
    expect([...MADE_SHOT_TYPES].sort()).toEqual(scheduler.sort());
  });
});

describe("THREE_POINT_SHOT_TYPES", () => {
  it("is the made shots the scheduler scores 3, every other one scoring 2", () => {
    const points = schedulerMadeShotPoints();
    const threes = [...points].filter(([, value]) => value === 3);
    const others = [...points].filter(([, value]) => value !== 3);
    expect([...THREE_POINT_SHOT_TYPES].sort()).toEqual(
      threes.map(([type]) => type).sort(),
    );
    expect(others.map(([, value]) => value)).toEqual(others.map(() => 2));
  });
});
