// src/frontend/features/matches/components/list/matches-by-round/match-row/matchRowFixtures.ts
import type { Match } from "@/features/matches/types/Match";
import { MatchStatus } from "@/shared/constants/match-statuses";

/**
 * A played fixture between "Home Club" and "Away Club", 80–70 over four
 * quarters, with only the fields the match row reads.
 *
 * @param overrides - the fields a spec changes
 * @returns the match
 */
export function playedMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 7,
    startsAt: "2026-10-01T18:00:00Z",
    status: MatchStatus.COMPLETED,
    homeTeam: { id: 1, number: 1, club: { id: 10, name: "Home Club" } },
    awayTeam: { id: 2, number: 1, club: { id: 20, name: "Away Club" } },
    homeTeamScore: 80,
    awayTeamScore: 70,
    forfeit: false,
    overtime: false,
    periodScores: [
      { period: 1, home: 20, away: 15 },
      { period: 2, home: 18, away: 20 },
      { period: 3, home: 22, away: 17 },
      { period: 4, home: 20, away: 18 },
    ],
    ...overrides,
  } as Match;
}
