// apps/frontend/features/matches/types/MatchTeam.ts
import type { MatchupSide } from "@/shared/components/domain/matches/Matchup";

import type { MatchPlayerWithStats } from "./MatchPlayerStats";
import type { MatchTeamStats } from "./MatchTeamStats";

/**
 * One side of a match as the match page uses it: what `Matchup` draws, with
 * the club always known, since a match side is always a club's team.
 */
export interface MatchTeam extends MatchupSide {
  readonly clubId: number;
  readonly clubName: string;
}

export interface MatchTeamWithStats extends MatchTeam {
  readonly players: MatchPlayerWithStats[];
  readonly stats: MatchTeamStats;
}
