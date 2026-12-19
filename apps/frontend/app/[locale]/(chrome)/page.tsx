// apps/frontend/app/[locale]/(chrome)/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { championshipsService } from "@/features/competitions/championships/api/championships.service";
import { poolsService } from "@/features/competitions/pools/api/pools.service";
import { standingsService } from "@/features/competitions/standings/api/standings.service";
import { matchesService } from "@/features/matches/api/matches.service";
import { ClubsMapTeaser } from "@/features/site/home/components/clubs-map-teaser";
import { CompetitionLevels } from "@/features/site/home/components/competition-levels";
import { ExploreShortcuts } from "@/features/site/home/components/ExploreShortcuts";
import { HomeHero } from "@/features/site/home/components/HomeHero";
import { HomeStats } from "@/features/site/home/components/HomeStats";
import { LatestRound } from "@/features/site/home/components/latest-round";
import { statsService } from "@/features/stats/api/stats.service";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

// Rendered per request: the image build has no backend to fetch stats from.
export const dynamic = "force-dynamic";

/**
 * Metadata for the home page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "home" });

  // Absolute: the home page is the site, so it does not want the
  // "· Beyond The Arc" suffix every other route inherits.
  return {
    title: {
      absolute: t("hero.metaTitle"),
    },
    description: t("hero.subtitle"),
  };
}

async function Home({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [stats, [featuredPool]] = await Promise.all([
    statsService.getStats(),
    poolsService.getRecent(),
  ]).catch(handleServerError);

  // The latest round band: the backend ranks the pools that played most
  // recently, and the first is the one featured. None yet (season start) means
  // no band, not an error.
  const latestRound = featuredPool
    ? await Promise.all([
        championshipsService.getById(featuredPool.championshipId),
        standingsService.getByPoolId(featuredPool.id),
        standingsService.getLiveByPoolId(featuredPool.id),
        matchesService.getByPoolId(featuredPool.id),
      ])
        .then(([championship, standings, liveStandings, matches]) => ({
          championship,
          pool: featuredPool,
          matches,
          standings,
          liveStandings,
        }))
        .catch(handleServerError)
    : null;

  return (
    <PageLayout edgeToEdge>
      <HomeHero />
      <HomeStats stats={stats} />
      {latestRound && <LatestRound {...latestRound} />}
      <ExploreShortcuts />
      <ClubsMapTeaser />
      <CompetitionLevels championshipsByLevel={stats.championshipsByLevel} />
    </PageLayout>
  );
}

export default withServerErrorState(Home);
