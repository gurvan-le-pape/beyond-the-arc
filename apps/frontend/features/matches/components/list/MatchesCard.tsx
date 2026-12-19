// apps/frontend/features/matches/components/list/MatchesCard.tsx
import { useLocale, useTranslations } from "next-intl";

import type { Match } from "@/features/matches/types/Match";
import { matchupSide } from "@/features/matches/utils/matchupSide";
import { EntityBadges } from "@/shared/components/domain/EntityBadges";
import {
  getLevelCardStyles,
  ListEntityCard,
} from "@/shared/components/domain/ListEntityCard";
import { Matchup } from "@/shared/components/domain/matches/Matchup";
import { Badge } from "@/shared/components/primitives/Badge";
import { Text } from "@/shared/components/typography/Text";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { cn } from "@/shared/utils/cn";
import { isMatchLinkable } from "@/shared/utils/isMatchLinkable";
import { formatMatchDate, formatMatchTime } from "@/shared/utils/matchDate";

import { ForfeitBadge } from "../ForfeitBadge";
import { LiveBadge } from "../LiveBadge";

interface MatchesCardProps {
  readonly match: Match;
}

/**
 * One match in a list: date and time, matchday badge, the two clubs, and the
 * score once it has finished. A failed match has nothing to open, so its card is
 * not a link. The level accent and the badges come from the match's pool and
 * championship, which every match carries.
 */
export function MatchesCard({ match }: MatchesCardProps) {
  const tMatches = useTranslations("matches");
  const locale = useLocale();

  const level = match.pool.championship.level;
  const config = getLevelCardStyles(level);

  return (
    <ListEntityCard
      href={isMatchLinkable(match.status) ? `/matches/${match.id}` : undefined}
      ariaLabel={tMatches("ariaLabelMatch", {
        home: match.homeTeam.club.name,
        away: match.awayTeam.club.name,
      })}
      level={level}
      headerLeft={
        <div className="flex items-center gap-2">
          <Text variant="label" className={cn("font-semibold", config.text)}>
            {formatMatchDate(match.startsAt, locale)}
            {/* Punctuation, not content: a screen reader would otherwise
                read "12 October, bullet, 20:00". */}
            <span aria-hidden="true"> • </span>
            {formatMatchTime(match.startsAt, locale)}
          </Text>
          <Badge variant="default" size="sm">
            {tMatches("matchdayLabel", { matchday: match.matchday })}
          </Badge>
        </div>
      }
      badges={
        <EntityBadges
          onTint
          category={match.pool.championship.category}
          gender={match.pool.championship.gender}
          division={match.pool.championship.division}
          poolLabel={tMatches("poolWithLetter", { letter: match.pool.letter })}
          level={level}
        />
      }
    >
      <div className="px-5 py-4">
        <Matchup
          home={matchupSide(match.homeTeam, match.homeTeamScore)}
          away={matchupSide(match.awayTeam, match.awayTeamScore)}
          status={match.status}
          size="card"
          belowScore={
            match.forfeit ? (
              <ForfeitBadge />
            ) : (
              match.status === MatchStatus.LIVE && <LiveBadge />
            )
          }
        />
      </div>
    </ListEntityCard>
  );
}
