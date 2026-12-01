// src/frontend/app/[locale]/(chrome)/(public)/championships/[championshipId]/page.tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { championshipsService } from "@/features/competitions/championships/api/championships.service";
import { ChampionshipBreadcrumb } from "@/features/competitions/championships/components/detail/ChampionshipBreadcrumb";
import { ChampionshipHeader } from "@/features/competitions/championships/components/detail/ChampionshipHeader";
import { ChampionshipPoolSelect } from "@/features/competitions/championships/components/detail/ChampionshipPoolSelect";
import { ChampionshipSections } from "@/features/competitions/championships/components/detail/ChampionshipSections";
import { buildChampionshipTitle } from "@/features/competitions/championships/utils/buildChampionshipTitle";
import { resolveOrganizationId } from "@/features/competitions/championships/utils/resolveOrganizationId";
import { resolvePoolId } from "@/features/competitions/championships/utils/resolvePoolId";
import { standingsService } from "@/features/competitions/standings/api/standings.service";
import { StandingsTable } from "@/features/competitions/standings/components/StandingsTable";
import { matchesService } from "@/features/matches/api/matches.service";
import { MatchesByRound } from "@/features/matches/components/list/matches-by-round";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { CompetitionLevel } from "@/shared/constants/competition-levels";
import type {
  LocalePageProps,
  SearchParamsProps,
} from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";
import { withServerErrorMetadata } from "@/shared/utils/withServerErrorMetadata";

// No route directives, and none needed: reading `?pool=` is a request-time API,
// which already renders this route per request and already keeps it out of the
// prerender pass. A `force-dynamic` alongside that says nothing extra, and a
// `generateStaticParams` returning [] is never called on a route that is always
// dynamic. Caching stays where it belongs, on `request`.

async function buildMetadata({
  params,
}: LocalePageProps<{ championshipId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const championshipId = parseRouteId(routeParams.championshipId);
  const [tCommon, tCompetitions] = await Promise.all([
    getTranslations({ locale, namespace: "common" }),
    getTranslations({ locale, namespace: "competitions" }),
  ]);

  const championship = await championshipsService
    .getById(championshipId)
    .catch(handleServerError);

  // A championship has no name of its own; the document title names it in
  // full, organiser and season included.
  const name = buildChampionshipTitle(championship, {
    gender: tCommon(`gender.${championship.gender}`),
    division: tCompetitions("divisionWithValue", {
      value: championship.division,
    }),
  });

  return {
    title: name,
    description: tCompetitions("championshipMeta", { name }),
  };
}

async function ChampionshipsDetailPage({
  params,
  searchParams,
}: LocalePageProps<{ championshipId: string }> &
  SearchParamsProps<{ pool?: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const championshipId = parseRouteId(routeParams.championshipId);
  const { pool: poolParam } = await searchParams;
  setRequestLocale(locale);

  const championship = await championshipsService
    .getById(championshipId)
    .catch(handleServerError);

  const organizationId = resolveOrganizationId(championship);
  if (!organizationId) notFound();

  const isDepartmental = championship.level === CompetitionLevel.DEPARTMENTAL;

  const { pools } = championship;
  if (pools.length === 0) notFound();

  const [{ items: championships }, { items: otherLevel }] = await Promise.all([
    // Its siblings: same organiser, same level.
    championshipsService.getAll({
      level: championship.level,
      ...(isDepartmental
        ? { committeeId: organizationId }
        : { leagueId: organizationId }),
      limit: 100,
    }),
    // The same category and gender at the other level of the same league:
    // regional from a departmental championship, departmental from a
    // regional one. National championships belong to no league.
    championship.level !== CompetitionLevel.NATIONAL &&
    championship.leagueId !== null
      ? championshipsService.getAll({
          level: isDepartmental
            ? CompetitionLevel.REGIONAL
            : CompetitionLevel.DEPARTMENTAL,
          leagueId: championship.leagueId,
          category: championship.category,
          gender: championship.gender,
          limit: 100,
        })
      : { items: [] },
  ]).catch(handleServerError);

  const poolId = resolvePoolId(pools, poolParam);

  // Both halves of the page are scoped to the selected pool, so they resolve
  // together once it is known.
  const [standings, matches] = await Promise.all([
    standingsService.getByPoolId(poolId),
    matchesService.getByPoolId(poolId),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      <ChampionshipSections
        header={
          <>
            <ChampionshipBreadcrumb championship={championship} />

            <ChampionshipHeader
              championship={championship}
              siblings={championships}
              otherLevel={otherLevel}
              poolSelect={
                pools.length > 1 && (
                  <ChampionshipPoolSelect
                    pools={pools}
                    selectedPoolId={poolId}
                  />
                )
              }
            />
          </>
        }
        standings={<StandingsTable standings={standings} />}
        matches={<MatchesByRound key={poolId} matches={matches} />}
      />
    </PageLayout>
  );
}

export default withServerErrorState(ChampionshipsDetailPage);

export const generateMetadata = withServerErrorMetadata(buildMetadata);
