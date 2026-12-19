// apps/frontend/features/matches/components/detail/live-matchup/index.tsx
"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useMatch } from "@/features/matches/api/useMatch";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { periodScoresFromEvents } from "@/features/matches/utils/periodScoresFromEvents";
import { Matchup } from "@/shared/components/domain/matches/Matchup";
import { Text } from "@/shared/components/typography/Text";
import { MatchStatus } from "@/shared/constants/matchStatuses";

import { LiveStatusLine } from "./LiveStatusLine";
import { useRefreshWhenFinished } from "./useRefreshWhenFinished";

interface LiveMatchupProps {
  /** The match as the server rendered it, being played at the time. */
  readonly initialMatch: MatchDetail;
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
}

/**
 * The match page's teams and score while the match is being played: the
 * score added up from the events so far, which the API leaves null until the
 * final whistle, and under it where the match stands. It follows the match
 * every 5 s through `useMatch`.
 *
 * When a poll fails it says the updates are paused until one succeeds. At the
 * whistle it shows the final score with "Final" under it, and asks the
 * server for the page again, which comes back as the finished match's, with
 * its stats.
 */
export function LiveMatchup({
  initialMatch,
  homeTeam,
  awayTeam,
}: LiveMatchupProps) {
  const t = useTranslations("matches");
  const { data: match, isRefetchError } = useMatch(initialMatch);
  const isLive = match.status === MatchStatus.LIVE;
  useRefreshWhenFinished(!isLive);

  const { home, away } = useMemo(() => {
    const periods = periodScoresFromEvents(
      match.matchEvents,
      homeTeam.teamId,
      awayTeam.teamId,
    );
    return periods.reduce(
      (total, period) => ({
        home: total.home + period.home,
        away: total.away + period.away,
      }),
      { home: 0, away: 0 },
    );
  }, [match.matchEvents, homeTeam.teamId, awayTeam.teamId]);

  const belowScore = isLive ? (
    <>
      <LiveStatusLine events={match.matchEvents} />
      {/* The last poll failed: what shows is the latest copy, and the clock
          would otherwise look stopped. Polling goes on, and the next copy
          that arrives clears this. */}
      {isRefetchError && (
        <Text variant="caption" as="p" role="status">
          {t("liveStatus.paused")}
        </Text>
      )}
    </>
  ) : (
    match.status === MatchStatus.COMPLETED && (
      <Text variant="caption" as="p" className="font-semibold">
        {t("liveStatus.final")}
      </Text>
    )
  );

  return (
    <Matchup
      home={{ ...homeTeam, score: isLive ? home : match.homeTeamScore }}
      away={{ ...awayTeam, score: isLive ? away : match.awayTeamScore }}
      status={match.status}
      size="hero"
      linked
      belowScore={belowScore}
    />
  );
}
