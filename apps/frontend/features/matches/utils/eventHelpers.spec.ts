// apps/frontend/features/matches/utils/eventHelpers.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

import {
  getEventStyle,
  getTeamIdFromEvent,
  tokenizeEventDescription,
} from "./eventHelpers";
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

  it("gives a timeout to the team that called it", () => {
    expect(
      getTeamIdFromEvent(eventOf({ type: EventType.TIMEOUT, teamId: AWAY })),
    ).toBe(AWAY);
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

describe("tokenizeEventDescription", () => {
  // An event's players, given as [id, name, role], in API order.
  function players(...list: [number, string, string][]): MatchEvent["players"] {
    return eventOf({
      type: EventType.MADE_LAYUP,
      players: list.map(([id, name, role]) => ({ id, name, role })),
    }).players;
  }

  it("links each player's name to that player, keeping the text between", () => {
    expect(
      tokenizeEventDescription(
        "Léa Roux scores, assisted by Inès Petit.",
        players(
          [7, "Léa Roux", Role.SHOOTER],
          [9, "Inès Petit", Role.ASSISTER],
        ),
      ),
    ).toEqual([
      { kind: "player", text: "Léa Roux", playerId: 7 },
      { kind: "text", text: " scores, assisted by " },
      { kind: "player", text: "Inès Petit", playerId: 9 },
      { kind: "text", text: "." },
    ]);
  });

  it("gives a name to the longer player when another's name begins it", () => {
    expect(
      tokenizeEventDescription(
        "Jean Martin fouls Jean.",
        players([3, "Jean", Role.VICTIM], [4, "Jean Martin", Role.FOULER]),
      ),
    ).toEqual([
      { kind: "player", text: "Jean Martin", playerId: 4 },
      { kind: "text", text: " fouls " },
      { kind: "player", text: "Jean", playerId: 3 },
      { kind: "text", text: "." },
    ]);
  });

  it("links every mention of a player listed in two roles", () => {
    expect(
      tokenizeEventDescription(
        "Léa Roux misses, Léa Roux rebounds.",
        players([7, "Léa Roux", Role.SHOOTER], [7, "Léa Roux", Role.REBOUNDER]),
      ),
    ).toEqual([
      { kind: "player", text: "Léa Roux", playerId: 7 },
      { kind: "text", text: " misses, " },
      { kind: "player", text: "Léa Roux", playerId: 7 },
      { kind: "text", text: " rebounds." },
    ]);
  });

  it("leaves a description with no players as plain text", () => {
    expect(tokenizeEventDescription("End of the first quarter.", [])).toEqual([
      { kind: "text", text: "End of the first quarter." },
    ]);
  });
});
