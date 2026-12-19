// apps/frontend/features/matches/components/detail/MatchHero.tsx
import { useLocale, useTranslations } from "next-intl";

import { Matchup } from "@/shared/components/domain/matches/Matchup";
import { Card } from "@/shared/components/primitives/Card";
import { Text } from "@/shared/components/typography/Text";
import type { MatchStatus } from "@/shared/constants/matchStatuses";
import { formatMatchDate, formatMatchTime } from "@/shared/utils/matchDate";

import type { MatchDetail } from "../../types/MatchDetail";
import type { MatchTeam } from "../../types/MatchTeam";
import { ForfeitBadge } from "../ForfeitBadge";
import { LiveMatchup } from "./live-matchup";

interface MatchHeroProps {
  readonly homeTeam: MatchTeam;
  readonly awayTeam: MatchTeam;
  readonly status: MatchStatus;
  readonly startsAt: Date | string;
  readonly matchday: number;
  readonly poolLetter: string;
  /** Marks the score as a forfeit's rather than a played result. */
  readonly forfeit: boolean;
  /**
   * The match, when it is being played: the teams and score then follow it
   * live instead of showing the server's copy.
   */
  readonly liveMatch: MatchDetail | null;
}

/**
 * The title block of a match page: the line that places the match in time and
 * in its competition — date, tip-off, matchday and pool — above the two teams
 * and their score.
 *
 * The score card is the visible title, so the page's heading is rendered for
 * screen readers only. Times are shown in the competition's zone, like every
 * other match date on the site.
 */
export function MatchHero({
  homeTeam,
  awayTeam,
  status,
  startsAt,
  matchday,
  poolLetter,
  forfeit,
  liveMatch,
}: MatchHeroProps) {
  const tMatches = useTranslations("matches");
  const locale = useLocale();

  const meta = [
    tMatches("startsAt", {
      date: formatMatchDate(startsAt, locale),
      time: formatMatchTime(startsAt, locale),
    }),
    tMatches("matchdayWithValue", { matchday }),
    tMatches("poolWithLetter", { letter: poolLetter }),
  ];

  return (
    <>
      <Text variant="pageTitle" className="sr-only">
        {tMatches("matchTitle", {
          homeTeam: homeTeam.teamName,
          awayTeam: awayTeam.teamName,
        })}
      </Text>

      <Card variant="header" padding="lg" className="space-y-4">
        <Text variant="caption" as="p" className="text-center">
          {meta.join(" · ")}
        </Text>
        {liveMatch ? (
          <LiveMatchup
            initialMatch={liveMatch}
            homeTeam={homeTeam}
            awayTeam={awayTeam}
          />
        ) : (
          <Matchup
            home={homeTeam}
            away={awayTeam}
            status={status}
            size="hero"
            linked
            belowScore={forfeit && <ForfeitBadge />}
          />
        )}
      </Card>
    </>
  );
}
