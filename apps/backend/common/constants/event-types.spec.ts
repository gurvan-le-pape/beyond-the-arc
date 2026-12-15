// apps/backend/common/constants/event-types.spec.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MADE_SHOT_TYPES } from "./event-types";

/** The keys of the scheduler's `MADE_SHOTS`, read from its source. */
function schedulerMadeShots(): string[] {
  const source = readFileSync(
    join(__dirname, "../../../../apps/scheduler/event_rules.py"),
    "utf8",
  );
  const block = source.slice(source.indexOf("MADE_SHOTS = {"));
  return [
    ...block.slice(0, block.indexOf("\n}")).matchAll(/^\s+"([^"]+)": \(/gm),
  ].map(([, type]) => type);
}

describe("MADE_SHOT_TYPES", () => {
  it("is the set of made shots the scheduler scores", () => {
    const scheduler = schedulerMadeShots();
    expect(scheduler).toHaveLength(9);
    expect([...MADE_SHOT_TYPES].sort()).toEqual(scheduler.sort());
  });
});
