// apps/frontend/features/matches/components/detail/live-matchup/index.tsx
"use client";

import { useTranslations } from "next-intl";

import { useMatch } from "@/features/matches/api/useMatch";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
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
 * score so far, as the API gives it to every page, and under it where the
 * match stands. It follows the match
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
      home={{ ...homeTeam, score: match.homeTeamScore }}
      away={{ ...awayTeam, score: match.awayTeamScore }}
      status={match.status}
      size="hero"
      linked
      belowScore={belowScore}
    />
  );
}
