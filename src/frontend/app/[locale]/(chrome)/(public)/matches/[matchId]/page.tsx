// src/frontend/app/[locale]/(chrome)/(public)/matches/[matchId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { matchesService } from "@/features/matches/api/matches.service";
import { MatchBody } from "@/features/matches/components/detail/MatchBody";
import { MatchBreadcrumb } from "@/features/matches/components/detail/MatchBreadcrumb";
import { MatchHero } from "@/features/matches/components/detail/MatchHero";
import { buildMatchTeam } from "@/features/matches/utils/buildMatchTeam";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";
import { withServerErrorMetadata } from "@/shared/utils/withServerErrorMetadata";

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

async function buildMetadata({
  params,
}: LocalePageProps<{ matchId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const matchId = parseRouteId(routeParams.matchId);
  const tMeta = await getTranslations({ locale, namespace: "matches" });

  const match = await matchesService.getById(matchId).catch(handleServerError);

  const teams = {
    homeTeam: match.homeTeam.club.name,
    awayTeam: match.awayTeam.club.name,
  };

  return {
    title: tMeta("matchTitle", teams),
    description: tMeta("meta", teams),
  };
}

async function MatchSummaryPage({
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
      />

      <MatchBody match={match} homeTeam={homeTeam} awayTeam={awayTeam} />
    </PageLayout>
  );
}

export default withServerErrorState(MatchSummaryPage);

export const generateMetadata = withServerErrorMetadata(buildMetadata);
