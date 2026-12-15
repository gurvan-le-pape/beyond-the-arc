// apps/backend/modules/teams/aggregate-team-season-stats.ts
import type { BoxScoreLineDto, PlayerSummaryDto } from "@common/dto";
import { aggregateSeasonStats } from "@common/utils";

import type { TeamSeasonStatsDto } from "./dto/teams.response.dto";

/**
 * The box-score rows of one match, as the aggregation reads them.
 */
export interface MatchParticipants {
  readonly players: readonly {
    readonly player: PlayerSummaryDto;
    readonly stats: BoxScoreLineDto;
  }[];
}

/**
 * Aggregates a team's season stats from its matches' box scores. It keeps only
 * the rows belonging to the requested team (a match may carry both teams' players),
 * sums the season totals, and counts the distinct players who appeared.
 *
 * Per-game averages divide by the number of games the team played — the
 * distinct matches it fielded players in — not by player-appearances, so
 * `pointsPerGame` is the team's points per match (~80), not per player.
 */
export function aggregateTeamSeasonStats(
  teamId: number,
  matches: readonly MatchParticipants[],
): TeamSeasonStatsDto {
  const teamMatches = matches.filter((match) =>
    match.players.some((p) => p.player.teamId === teamId),
  );
  const participants = teamMatches.flatMap((match) =>
    match.players.filter((p) => p.player.teamId === teamId),
  );

  return {
    ...aggregateSeasonStats(
      participants.map((p) => p.stats),
      teamMatches.length,
    ),
    players: new Set(participants.map((p) => p.player.id)).size,
  };
}
