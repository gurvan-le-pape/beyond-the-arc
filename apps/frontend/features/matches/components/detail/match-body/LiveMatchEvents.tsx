// apps/frontend/features/matches/components/detail/match-body/LiveMatchEvents.tsx
"use client";

import { useMemo } from "react";

import { useMatch } from "@/features/matches/api/useMatch";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { periodScoresFromEvents } from "@/features/matches/utils/periodScoresFromEvents";
import { MatchStatus } from "@/shared/constants/matchStatuses";

import { MatchEvents } from "./match-summary-tabs/match-events";

interface LiveMatchEventsProps {
  /** The match as the server rendered it, being played at the time. */
  readonly initialMatch: MatchDetail;
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
}

/**
 * The play-by-play of a match being played, following it every 5 s through
 * `useMatch`, the query the header follows too.
 *
 * Only the play-by-play: the team and player stats come from the box score,
 * which is written at the final whistle, when the page is replaced by the
 * finished match's. Until then the period scores are added up from the events.
 */
export function LiveMatchEvents({
  initialMatch,
  homeTeam,
  awayTeam,
}: LiveMatchEventsProps) {
  const { data: match } = useMatch(initialMatch);
  const periodScores = useMemo(
    () =>
      periodScoresFromEvents(
        match.matchEvents,
        homeTeam.teamId,
        awayTeam.teamId,
      ),
    [match.matchEvents, homeTeam.teamId, awayTeam.teamId],
  );

  return (
    <MatchEvents
      events={match.matchEvents}
      periodScores={periodScores}
      homeTeam={homeTeam}
      awayTeam={awayTeam}
      isLive={match.status === MatchStatus.LIVE}
    />
  );
}
