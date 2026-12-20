// apps/frontend/features/matches/utils/groupShotEventsByPlayer.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { Role } from "@/shared/constants/roles";

import { groupShotEventsByPlayer } from "./groupShotEventsByPlayer";
import { eventOf } from "./matchEventFixtures";

const ANA = 1;
const BO = 2;

// An event whose players are given as [role, playerId] pairs.
function event(
  eventType: string,
  players: [string, number][],
  shotLocation: { x: number; y: number } | null = { x: 3, y: 2 },
): MatchEvent {
  return eventOf({
    type: eventType,
    shotLocation,
    players: players.map(([role, id]) => ({ role, id })),
  });
}

describe("groupShotEventsByPlayer", () => {
  it("keeps each shot's location and whether it went in, by shooter", () => {
    const shots = groupShotEventsByPlayer([
      event(
        "made_layup",
        [
          [Role.SHOOTER, ANA],
          [Role.ASSISTER, BO],
        ],
        {
          x: 1.5,
          y: 1,
        },
      ),
      event("missed_step_back_three", [[Role.SHOOTER, BO]], { x: 4, y: 8 }),
    ]);

    expect(shots).toEqual({
      [ANA]: [{ x: 1.5, y: 1, made: true }],
      [BO]: [{ x: 4, y: 8, made: false }],
    });
  });

  it("counts an and-one as made, though its name does not say so", () => {
    const shots = groupShotEventsByPlayer([
      event("3_point_and_1", [
        [Role.SHOOTER, ANA],
        [Role.FOULER, BO],
      ]),
      event("2_point_int_and_1", [
        [Role.SHOOTER, ANA],
        [Role.FOULER, BO],
      ]),
    ]);

    expect(shots[ANA]?.map((s) => s.made)).toEqual([true, true]);
  });

  it("gives a blocked shot, missed, to the player it was blocked on", () => {
    const shots = groupShotEventsByPlayer([
      event("blocked_shot", [
        [Role.BLOCKER, BO],
        [Role.BLOCKED, ANA],
      ]),
    ]);

    expect(shots).toEqual({ [ANA]: [{ x: 3, y: 2, made: false }] });
  });

  it("skips events without a location or without a shooter", () => {
    const shots = groupShotEventsByPlayer([
      event("defensive_rebound", [[Role.REBOUNDER, ANA]], null),
      event("free_throw_made", [[Role.SHOOTER, ANA]], null),
      event("steal", [[Role.STEALER, BO]]),
    ]);

    expect(shots).toEqual({});
  });
});
