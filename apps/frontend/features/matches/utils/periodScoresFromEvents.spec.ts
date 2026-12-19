// apps/frontend/features/matches/utils/periodScoresFromEvents.spec.ts
import { describe, expect, it } from "vitest";

import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

import { eventOf } from "./matchEventFixtures";
import { periodScoresFromEvents } from "./periodScoresFromEvents";

const HOME = 1;
const AWAY = 2;

function by(teamId: number, type: string, period: number) {
  return eventOf({
    type,
    period,
    players: [{ role: Role.SHOOTER, id: teamId * 10, teamId }],
  });
}

describe("periodScoresFromEvents", () => {
  it("adds each side's points per period", () => {
    const events = [
      by(HOME, EventType.MADE_LAYUP, 1),
      by(AWAY, EventType.MADE_STEP_BACK_THREE, 1),
      by(HOME, EventType.FREE_THROW_MADE, 1),
      by(AWAY, EventType.MADE_DUNK, 2),
    ];

    expect(periodScoresFromEvents(events, HOME, AWAY)).toEqual([
      { period: 1, home: 3, away: 3 },
      { period: 2, home: 0, away: 2 },
    ]);
  });

  it("scores nothing for a miss, a rebound or a foul", () => {
    const events = [
      by(HOME, EventType.MISSED_LAYUP, 1),
      by(HOME, EventType.DEFENSIVE_REBOUND, 1),
      by(AWAY, EventType.FREE_THROW_MISSED, 1),
    ];

    expect(periodScoresFromEvents(events, HOME, AWAY)).toEqual([
      { period: 1, home: 0, away: 0 },
    ]);
  });

  it("lists a period from its first event, so an overtime appears as it starts", () => {
    const events = [
      by(HOME, EventType.MADE_LAYUP, 4),
      eventOf({ type: EventType.QUARTER_END, period: 4 }),
      eventOf({ type: EventType.TIMEOUT, period: 5, teamId: AWAY }),
    ];

    expect(periodScoresFromEvents(events, HOME, AWAY)).toEqual([
      { period: 4, home: 2, away: 0 },
      { period: 5, home: 0, away: 0 },
    ]);
  });

  it("is empty before the first event", () => {
    expect(periodScoresFromEvents([], HOME, AWAY)).toEqual([]);
  });
});
