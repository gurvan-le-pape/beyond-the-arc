// apps/frontend/app/[locale]/(chrome)/(public)/players/[playerId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { matchesService } from "@/features/matches/api/matches.service";
import { playersService } from "@/features/players/api/players.service";
import { PlayerComparison } from "@/features/players/components/detail/player-comparison";
import { PlayerHeader } from "@/features/players/components/detail/PlayerHeader";
import { PlayerMatchHistoryTable } from "@/features/players/components/detail/PlayerMatchHistoryTable";
import { SeasonShotChart } from "@/features/shot-chart/components/variants/SeasonShotChart";
import { TeamBreadcrumb } from "@/features/teams/components/detail/TeamBreadcrumb";
import { PerGameStatsPanel } from "@/shared/components/domain/PerGameStatsPanel";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";
import { withServerErrorMetadata } from "@/shared/utils/withServerErrorMetadata";

/**
 * Pre-build list for player detail: always empty. Returning `[]` opts the
 * route into ISR without pre-building it; without the export, `dynamicParams`
 * and `revalidate` below are inert. See docs/frontend.md, "Rendering
 * strategies".
 */
export function generateStaticParams() {
  return [];
}

export const dynamicParams = true;
// 60s because the match-history and events fetches are `ServerRevalidate.LIVE`
// and the lowest revalidate in a route sets the frequency for the whole route.
export const revalidate = 60;

async function buildMetadata({
  params,
}: LocalePageProps<{ playerId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const playerId = parseRouteId(routeParams.playerId);
  const t = await getTranslations({ locale, namespace: "players" });

  const player = await playersService
    .getById(playerId)
    .catch(handleServerError);

  return {
    title: player.name,
    description: t("meta", { name: player.name }),
  };
}

async function PlayerDetailPage({
  params,
}: LocalePageProps<{ playerId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const playerId = parseRouteId(routeParams.playerId);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "players" });

  const [player, matches, shots] = await Promise.all([
    playersService.getById(playerId),
    playersService.getMatches(playerId),
    matchesService.getShotsByPlayerId(playerId),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      <TeamBreadcrumb team={player.team} current={player.name} />
      <PlayerHeader player={player} />

      <PerGameStatsPanel stats={player.seasonStats} />

      <PlayerMatchHistoryTable teamId={player.team.id} matches={matches} />

      <PlayerComparison player={player} />

      <SeasonShotChart
        shots={shots}
        title={t("playerDetail.shotchartTitle")}
        description={t("playerDetail.shotchartDescription")}
      />
    </PageLayout>
  );
}

export default withServerErrorState(PlayerDetailPage);

export const generateMetadata = withServerErrorMetadata(buildMetadata);
