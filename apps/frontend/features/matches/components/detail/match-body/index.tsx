// apps/frontend/features/matches/components/detail/match-body/index.tsx
import { CalendarClock, CircleAlert, Flag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { forfeitSides } from "@/features/matches/utils/forfeitSides";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { formatMatchDate, formatMatchTime } from "@/shared/utils/matchDate";

import { LiveMatchEvents } from "./LiveMatchEvents";
import { MatchSummaryTabs } from "./match-summary-tabs";
import { MatchNotice } from "./MatchNotice";
import { SeasonComparison } from "./SeasonComparison";

interface MatchBodyProps {
  readonly match: MatchDetail;
  readonly homeTeam: MatchTeamWithStats;
  readonly awayTeam: MatchTeamWithStats;
  /**
   * The pool's official standings, read for a match not yet played only.
   * `null` when they could not be loaded, or for any other match.
   */
  readonly standings: readonly StandingRow[] | null;
}

/**
 * What a match page shows under its hero, by the match's state: a played
 * match its stats and play-by-play, and every other match a notice instead.
 * A forfeit was never played, so it has neither; a match the simulator failed
 * to play has no result; a match being played has its play-by-play, followed
 * live; and a match not yet played says when it tips off, then compares the two
 * teams' seasons so far. No list links to a failed match, so a reader arrives
 * at one by a direct link.
 */
export function MatchBody({
  match,
  homeTeam,
  awayTeam,
  standings,
}: MatchBodyProps) {
  const tMatches = useTranslations("matches");
  const locale = useLocale();

  if (match.forfeit) {
    const { forfeiting, winner } = forfeitSides(homeTeam, awayTeam);
    return (
      <MatchNotice icon={Flag} title={tMatches("forfeitNotice.title")}>
        {tMatches("forfeitNotice.body", {
          team: forfeiting.teamName,
          winner: winner.teamName,
          score: `${winner.score}–${forfeiting.score}`,
        })}
      </MatchNotice>
    );
  }

  switch (match.status) {
    case MatchStatus.COMPLETED:
      return (
        <MatchSummaryTabs
          homeTeam={homeTeam}
          awayTeam={awayTeam}
          matchEvents={match.matchEvents}
          periodScores={match.periodScores}
        />
      );
    case MatchStatus.LIVE:
      return (
        <LiveMatchEvents
          initialMatch={match}
          homeTeam={homeTeam}
          awayTeam={awayTeam}
        />
      );
    case MatchStatus.FAILED:
      return (
        <MatchNotice
          icon={CircleAlert}
          title={tMatches("resultUnavailableNotice.title")}
        >
          {tMatches("resultUnavailableNotice.body")}
        </MatchNotice>
      );
    case MatchStatus.SCHEDULED:
    case MatchStatus.GENERATING:
      return (
        <>
          <MatchNotice
            icon={CalendarClock}
            title={tMatches("upcomingMatch.title")}
          >
            {tMatches("upcomingMatch.body", {
              date: formatMatchDate(match.startsAt, locale),
              time: formatMatchTime(match.startsAt, locale),
            })}
          </MatchNotice>
          <SeasonComparison
            homeTeam={homeTeam}
            awayTeam={awayTeam}
            standings={standings}
          />
        </>
      );
  }
}
