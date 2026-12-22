// apps/frontend/app/[locale]/(chrome)/(public)/matches/[matchId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { standingsService } from "@/features/competitions/standings/api/standings.service";
import { matchesService } from "@/features/matches/api/matches.service";
import { MatchBody } from "@/features/matches/components/detail/match-body";
import { MatchBreadcrumb } from "@/features/matches/components/detail/MatchBreadcrumb";
import { MatchHero } from "@/features/matches/components/detail/MatchHero";
import { buildMatchTeam } from "@/features/matches/utils/buildMatchTeam";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import type { LocalePageProps } from "@/shared/types/PageProps";
import {
  handleOptionalServerError,
  handleServerError,
} from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";

/**
 * Pre-build list for match detail: always empty. Returning `[]` opts the
 * route into ISR without pre-building it; without the export, `dynamicParams`
 * and `revalidate` below are inert. See docs/frontend.md, "Rendering
 * strategies".
 */
export function generateStaticParams() {
  return [];
}

export const dynamicParams = true;
// 60s because every fetch here is `ServerRevalidate.LIVE` and the lowest
// revalidate in a route sets the frequency for the whole route.
export const revalidate = 60;

/** Title and description from the match itself; a failed fetch throws, as in the page. */
export async function generateMetadata({
  params,
}: LocalePageProps<{ matchId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const matchId = parseRouteId(routeParams.matchId);
  const t = await getTranslations({ locale, namespace: "matches" });

  const match = await matchesService.getById(matchId).catch(handleServerError);

  const teams = {
    homeTeam: match.homeTeam.club.name,
    awayTeam: match.awayTeam.club.name,
  };

  return {
    title: t("matchTitle", teams),
    description: t("meta", teams),
  };
}

/**
 * The match page. A failed fetch throws, so that Next keeps the last good copy,
 * except the standings of an upcoming match, which the page can do without.
 */
export default async function MatchSummaryPage({
  params,
}: LocalePageProps<{ matchId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const matchId = parseRouteId(routeParams.matchId);
  setRequestLocale(locale);

  const [match, playerMatchStats] = await Promise.all([
    matchesService.getById(matchId),
    matchesService.getPlayerStatsByMatchId(matchId),
  ]).catch(handleServerError);

  // Only an upcoming match compares the two teams, so no other pays for the
  // standings. Without them the page still says when the match tips off.
  const isUpcoming =
    match.status === MatchStatus.SCHEDULED ||
    match.status === MatchStatus.GENERATING;
  const standings = isUpcoming
    ? await standingsService
        .getByPoolId(match.pool.id)
        .catch(handleOptionalServerError)
    : null;

  const { stats, homeTeamStats, awayTeamStats } = playerMatchStats;
  const homeTeam = buildMatchTeam(
    match.homeTeam,
    match.homeTeamScore,
    stats,
    homeTeamStats,
  );
  const awayTeam = buildMatchTeam(
    match.awayTeam,
    match.awayTeamScore,
    stats,
    awayTeamStats,
  );

  return (
    <PageLayout>
      <MatchBreadcrumb
        pool={match.pool}
        matchName={`${homeTeam.teamName} – ${awayTeam.teamName}`}
      />

      <MatchHero
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        status={match.status}
        startsAt={match.startsAt}
        matchday={match.matchday}
        poolLetter={match.pool.letter}
        forfeit={match.forfeit}
        liveMatch={match.status === MatchStatus.LIVE ? match : null}
      />

      <MatchBody
        match={match}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        standings={standings}
      />
    </PageLayout>
  );
}
