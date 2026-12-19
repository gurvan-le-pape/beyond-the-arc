// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-filters/pickablePlayers.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

import { pickablePlayers } from "./pickablePlayers";

const HOME = 1;
const AWAY = 2;

function side(players: { id: number; name: string }[]): MatchTeamWithStats {
  return {
    teamId: HOME,
    players: players.map((player) => ({ player: { ...player, number: 4 } })),
  } as unknown as MatchTeamWithStats;
}

const EVENTS = [
  eventOf({
    id: 1,
    type: EventType.STEAL,
    players: [
      { role: Role.STEALER, id: 10, teamId: HOME, name: "Ann" },
      { role: Role.VICTIM, id: 20, teamId: AWAY, name: "Bea" },
    ],
  }),
  eventOf({
    id: 2,
    type: EventType.MADE_LAYUP,
    players: [{ role: Role.SHOOTER, id: 10, teamId: HOME, name: "Ann" }],
  }),
  eventOf({
    id: 3,
    type: EventType.MISSED_DUNK,
    players: [{ role: Role.SHOOTER, id: 11, teamId: HOME, name: "Cat" }],
  }),
];

describe("pickablePlayers", () => {
  it("takes the box score's squad once it is written", () => {
    expect(
      pickablePlayers(side([{ id: 12, name: "Dee" }]), EVENTS).map((p) => p.id),
    ).toEqual([12]);
  });

  it("before it, takes the side's players named in the events, each once", () => {
    expect(pickablePlayers(side([]), EVENTS).map((p) => p.name)).toEqual([
      "Ann",
      "Cat",
    ]);
  });

  it("has nobody before the first play", () => {
    expect(pickablePlayers(side([]), [])).toEqual([]);
  });
});
