// src/frontend/features/players/components/detail/player-comparison/comparisonFixtures.ts
import type { PlayerDetail } from "@/features/players/types/PlayerDetail";
import type { PlayerCareerStats } from "@/features/stats/types/PlayerCareerStats";

/**
 * A season's per-game averages, with only `pointsPerGame` told apart.
 *
 * @param pointsPerGame - the player's points per game
 * @returns the stats
 */
export function seasonStats(pointsPerGame: number): PlayerCareerStats {
  return {
    gamesPlayed: 10,
    points: pointsPerGame * 10,
    rebounds: 50,
    assists: 30,
    steals: 10,
    blocks: 5,
    turnovers: 20,
    fouls: 25,
    pointsPerGame,
    reboundsPerGame: 5,
    assistsPerGame: 3,
    stealsPerGame: 1,
    blocksPerGame: 0.5,
    turnoversPerGame: 2,
    foulsPerGame: 2.5,
  };
}

/**
 * A player with their season stats, with only the fields the comparison reads.
 *
 * @param id - the player's id
 * @param name - their name
 * @param pointsPerGame - their points per game
 * @returns the player
 */
export function playerDetail(
  id: number,
  name: string,
  pointsPerGame: number,
): PlayerDetail {
  return {
    id,
    name,
    number: id,
    team: { gender: "male", category: "U18", club: { name: `Club ${id}` } },
    seasonStats: seasonStats(pointsPerGame),
  } as unknown as PlayerDetail;
}
