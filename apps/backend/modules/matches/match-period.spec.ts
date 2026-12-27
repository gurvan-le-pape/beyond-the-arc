// apps/backend/modules/matches/match-period.spec.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  gameSecondsOf,
  OVERTIME_SECONDS,
  QUARTER_SECONDS,
  REGULATION_QUARTERS,
} from "./match-period";

/**
 * A constant of the simulator, read from its source: `NAME = 600`, a literal,
 * so that this test never has to evaluate Python.
 */
function simulatorConstant(name: string): number {
  const source = readFileSync(
    join(__dirname, "../../../../apps/scheduler/simulation/match_simulator.py"),
    "utf8",
  );
  const value = new RegExp(`^${name} = (\\d+)\\s*(#.*)?$`, "m").exec(
    source,
  )?.[1];
  if (value === undefined) throw new Error(`${name} not found`);
  return Number(value);
}

describe("the period lengths", () => {
  // The simulator writes each event's clock in these; the game time is read from them.
  it("are the simulator's", () => {
    expect({
      quarter: QUARTER_SECONDS,
      quarters: REGULATION_QUARTERS,
      overtime: OVERTIME_SECONDS,
    }).toEqual({
      quarter: simulatorConstant("QUARTER_LENGTH"),
      quarters: simulatorConstant("QUARTERS"),
      overtime: simulatorConstant("OVERTIME_LENGTH"),
    });
  });
});

describe("gameSecondsOf", () => {
  it.each([
    ["the tip-off", 1, 600, 0],
    ["the first quarter's buzzer", 1, 0, 600],
    ["the second quarter's start", 2, 600, 600],
    ["a moment of the fourth quarter", 4, 12, 2388],
    ["the end of regulation", 4, 0, 2400],
    ["the first overtime's start", 5, 300, 2400],
    ["a moment of the first overtime", 5, 295, 2405],
    ["the second overtime's buzzer", 6, 0, 3000],
  ])("places %s", (_moment, period, secondsLeft, gameSeconds) => {
    expect(gameSecondsOf({ period, secondsLeft })).toBe(gameSeconds);
  });
});
