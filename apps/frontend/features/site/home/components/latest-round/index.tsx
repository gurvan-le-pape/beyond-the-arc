// apps/frontend/features/site/home/components/latest-round/index.tsx
import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import { buildChampionshipHeading } from "@/features/competitions/championships/utils/buildChampionshipHeading";
import { buildChampionshipOrganizer } from "@/features/competitions/championships/utils/buildChampionshipOrganizer";
import type { RecentPool } from "@/features/competitions/pools/types/RecentPool";
import { LiveStandings } from "@/features/competitions/standings/components/live-standings";
import type { LiveStandingRow } from "@/features/competitions/standings/types/LiveStandingRow";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import type { Match } from "@/features/matches/types/Match";
import { TextLink } from "@/shared/components/primitives/TextLink";
import { Text } from "@/shared/components/typography/Text";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { formatMatchDay } from "@/shared/utils/matchDate";

import { RoundResults } from "./RoundResults";

/** Standings rows shown before the link to the full table. */
const STANDINGS_PREVIEW_ROWS = 5;

interface LatestRoundProps {
  readonly championship: Championship;
  /** The pool to feature, and the matchday it last played. */
  readonly pool: RecentPool;
  /** Every match of the pool; the section keeps the round's live and played ones. */
  readonly matches: Match[];
  readonly standings: StandingRow[];
  /** The same table as it stands, live matches counted, shown while the pool plays. */
  readonly liveStandings: LiveStandingRow[];
}

/**
 * The home page's live band: one pool's latest matchday results beside its
 * standings, so the page shows the data and not only counts of it. While the
 * round is being played, its live matches show with their score so far and
 * the heading says so. The
 * standings stop at the top of the table; the rest is a link away.
 *
 * Which pool is the caller's decision — the backend's `/pools/recent` order.
 * This names its championship, keeps the round's live and played matches and lays them
 * out. A server component: nothing here is interactive.
 */
export function LatestRound({
  championship,
  pool,
  matches,
  standings,
  liveStandings,
}: LatestRoundProps) {
  const t = useTranslations("home.latestRound");
  const tCommon = useTranslations("common");
  const tCompetitions = useTranslations("competitions");
  const locale = useLocale();

  const { matchday } = pool;
  const playedOn = formatMatchDay(pool.playedAt, locale);
  const championshipHref = `/championships/${championship.id}?pool=${pool.id}`;
  // The organisation is the name and the rest of the title is detail under it.
  const championshipName = buildChampionshipOrganizer(
    championship,
    tCommon(`competition.levels.${championship.level}`),
  );
  const championshipDetails = [
    buildChampionshipHeading(championship, {
      gender: tCommon(`gender.${championship.gender}`),
      division: tCompetitions("divisionWithValue", {
        value: championship.division,
      }),
    }),
    championship.seasonYear,
  ]
    .filter(Boolean)
    .join(" · ");
  // The round may still be being played: show its live matches, with their
  // score so far, and its finished ones; not those yet to tip off.
  const roundResults = matches.filter(
    (match) =>
      match.matchday === matchday &&
      (match.status === MatchStatus.LIVE ||
        match.status === MatchStatus.COMPLETED),
  );
  const isBeingPlayed = roundResults.some(
    (match) => match.status === MatchStatus.LIVE,
  );

  const onward = (label: string, href = championshipHref) => (
    <span className="text-sm">
      <TextLink href={href}>
        {label}
        <ArrowRight aria-hidden="true" className="ml-1 inline h-4 w-4" />
      </TextLink>
    </span>
  );

  return (
    <section
      aria-labelledby="latest-round-title"
      className="border-b border-divide px-6 py-10 md:px-8"
    >
      <div className="mb-8">
        <Text variant="overline">
          {t(isBeingPlayed ? "eyebrowLive" : "eyebrow", {
            matchday,
            date: playedOn,
          })}
        </Text>
        <Text variant="h1" as="h2" id="latest-round-title" className="mt-2">
          {championshipName}
        </Text>
        <Text variant="body" className="mt-1">
          {championshipDetails}
        </Text>
        {isBeingPlayed && (
          <p className="mt-3">{onward(t("allLive"), "/live")}</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <RoundResults matches={roundResults} action={onward(t("allResults"))} />

        <LiveStandings
          official={standings.slice(0, STANDINGS_PREVIEW_ROWS)}
          live={liveStandings.slice(0, STANDINGS_PREVIEW_ROWS)}
          variant="summary"
          action={onward(t("fullStandings"))}
        />
      </div>
    </section>
  );
}
