// apps/frontend/features/matches/utils/buildMatchTeam.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchPlayerWithStats } from "@/features/matches/types/MatchPlayerStats";
import type { MatchTeamRef } from "@/features/matches/types/MatchTeamRef";
import type { MatchTeamStats } from "@/features/matches/types/MatchTeamStats";

import { buildMatchTeam } from "./buildMatchTeam";

const home = {
  id: 10,
  number: 1,
  club: { id: 100, name: "Garonne Avenir", committeeId: 5, leagueId: 2 },
} as MatchTeamRef;

const stats = {} as MatchTeamStats;

/** A player line of the flat, both-sides list the API returns. */
function playerOf(teamId: number, playerId: number): MatchPlayerWithStats {
  return {
    player: { id: playerId, team: { id: teamId } },
  } as MatchPlayerWithStats;
}

describe("buildMatchTeam", () => {
  it("builds a side for a match that has not been played", () => {
    const side = buildMatchTeam(home, null, [], stats);

    expect(side.teamId).toBe(10);
    expect(side.teamName).toBe("Garonne Avenir\u00a0-\u2060\u00a01");
    expect(side.clubId).toBe(100);
    expect(side.clubName).toBe("Garonne Avenir");
    expect(side.score).toBeNull();
    expect(side.players).toEqual([]);
  });

  it("keeps only this side's players and the official score", () => {
    const players = [playerOf(10, 1), playerOf(20, 2), playerOf(10, 3)];

    const side = buildMatchTeam(home, 72, players, stats);

    expect(side.players.map((p) => p.player.id)).toEqual([1, 3]);
    expect(side.score).toBe(72);
  });
});
