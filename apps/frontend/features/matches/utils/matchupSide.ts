// apps/frontend/features/matches/utils/matchupSide.ts
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import type { MatchTeamRef } from "@/features/matches/types/MatchTeamRef";
import { formatTeamName } from "@/shared/utils/teamName";

/**
 * One side of a match record, as `Matchup` draws it.
 *
 * @param team - the side as the match record references it
 * @param score - its final score, `null` unless the match is completed
 * @returns the side for `Matchup`, its club always set
 */
export function matchupSide(
  team: MatchTeamRef,
  score: number | null,
): MatchTeam {
  return {
    teamId: team.id,
    teamName: formatTeamName(team.club.name, team.number),
    clubId: team.club.id,
    clubName: team.club.name,
    score,
  };
}
