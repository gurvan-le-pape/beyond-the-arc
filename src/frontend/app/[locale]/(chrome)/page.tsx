// src/frontend/app/[locale]/(chrome)/page.tsx
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { championshipsService } from "@/features/competitions/championships/api";
import { leaderboardsService } from "@/features/competitions/leaderboards/api";
import { poolsService } from "@/features/competitions/pools/api";
import { matchesService } from "@/features/matches/api";
import {
  ClubsMapTeaser,
  CompetitionLevels,
  ExploreShortcuts,
  HomeHero,
  HomeStats,
  LatestRound,
} from "@/features/site/home/components";
import { statsService } from "@/features/stats/api";
import { withServerErrorState } from "@/shared/components/feedback";
import { PageLayout } from "@/shared/components/layout";
import type { LocalePageProps } from "@/shared/types";
import { handleServerError } from "@/shared/utils";

// Rendered per request: the image build has no backend to fetch stats from.
// It never calls setRequestLocale, so next-intl reads headers(), which only
// works because the page stays out of the prerender pass.
export const dynamic = "force-dynamic";

/**
 * Metadata for the home page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "home" });

  // Absolute: the home page is the site, so it does not want the
  // "· Beyond The Arc" suffix every other route inherits.
  return {
    title: {
      absolute: tMeta("hero.metaTitle"),
    },
    description: tMeta("hero.subtitle"),
  };
}

async function Home() {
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
        leaderboardsService.getByPoolId(featuredPool.id),
        matchesService.getByPoolId(featuredPool.id),
      ])
        .then(([championship, leaderboard, matches]) => ({
          championship,
          pool: featuredPool,
          matches,
          leaderboard,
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
