// src/frontend/features/matches/utils/eventHelpers.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventType } from "@/shared/constants/event-types";
import { Role } from "@/shared/constants/roles";

import { getEventStyle, getTeamIdFromEvent } from "./eventHelpers";
import { eventOf } from "./matchEventFixtures";

const HOME = 1;
const AWAY = 2;

// An event whose players are given as [role, teamId] pairs, in API order.
function event(eventType: string, players: [string, number][]): MatchEvent {
  return eventOf({
    type: eventType,
    players: players.map(([role, teamId], index) => ({
      role,
      id: index + 1,
      teamId,
    })),
  });
}

describe("getTeamIdFromEvent", () => {
  it("gives a block to the blocker's team, not the blocked shooter's", () => {
    expect(
      getTeamIdFromEvent(
        event(EventType.BLOCKED_SHOT, [
          [Role.BLOCKED, HOME],
          [Role.BLOCKER, AWAY],
        ]),
      ),
    ).toBe(AWAY);
  });

  it("gives a substitution to the team making it", () => {
    expect(
      getTeamIdFromEvent(
        event(EventType.SUBSTITUTION, [
          [Role.EXITING_PLAYER, HOME],
          [Role.ENTERING_PLAYER, HOME],
        ]),
      ),
    ).toBe(HOME);
  });

  it("has no team for an event without players", () => {
    expect(getTeamIdFromEvent(event(EventType.QUARTER_END, []))).toBe(
      undefined,
    );
  });
});

describe("getEventStyle", () => {
  it.each([
    [EventType.MADE_STEP_BACK_THREE, 3],
    [EventType.THREE_POINT_AND_1, 3],
    [EventType.MADE_LAYUP, 2],
    [EventType.TWO_POINT_INT_AND_1, 2],
    [EventType.FREE_THROW_MADE, 1],
    // Named like scoring events, but they score nothing.
    [EventType.MISSED_STEP_BACK_THREE, 0],
    [EventType.FREE_THROW_MISSED, 0],
    [EventType.THREE_POINT_SHOOTING_FOUL, 0],
    ["alley_oop", 0],
  ])("gives %s %i points", (eventType, points) => {
    expect(getEventStyle(eventType).points).toBe(points);
  });
});
