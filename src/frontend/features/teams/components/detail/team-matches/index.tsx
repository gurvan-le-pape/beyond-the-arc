// src/frontend/features/teams/components/detail/team-matches/index.tsx
"use client";

import { useTranslations } from "next-intl";

import { MatchHistoryTable } from "@/features/matches/components/MatchHistoryTable";
import { useMatchHistoryColumns } from "@/features/matches/hooks/useMatchHistoryColumns";

import type { Team } from "../../../types/Team";
import type { TeamMatchHistory } from "../../../types/TeamMatchHistory";
import { splitMatchHistory } from "./splitMatchHistory";

interface TeamMatchesProps {
  readonly team: Team;
  /** The team's whole season, played and to come, as the API returns it. */
  readonly matches: TeamMatchHistory[];
}

/**
 * A team's season in two sections: the matches it has played, with the final
 * score, then up to three still to come, soonest first, in the same columns
 * without the result. The second renders nothing once the season is over, so
 * a finished season shows no empty section.
 *
 * `team` is not rendered — it gives the opponent column the id it needs to
 * work out which side was this team.
 */
export function TeamMatches({ team, matches }: TeamMatchesProps) {
  const tTeams = useTranslations("teams");
  const { past, upcoming } = splitMatchHistory(matches);
  const pastColumns = useMatchHistoryColumns<TeamMatchHistory>(team.id);
  // A fixture's start time is still worth knowing; a result's is not.
  const upcomingColumns = useMatchHistoryColumns<TeamMatchHistory>(team.id, {
    withTime: true,
    withResult: false,
  });

  return (
    <>
      <MatchHistoryTable
        title={tTeams("teamDetail.matchHistoryTitle")}
        matches={past}
        columns={pastColumns}
      />
      {upcoming.length > 0 && (
        <MatchHistoryTable
          title={tTeams("teamDetail.upcomingMatchesTitle")}
          matches={upcoming}
          columns={upcomingColumns}
          maxRows={3}
        />
      )}
    </>
  );
}
