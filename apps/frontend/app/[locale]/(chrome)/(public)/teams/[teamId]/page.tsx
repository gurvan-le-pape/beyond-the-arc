// apps/frontend/app/[locale]/(chrome)/(public)/teams/[teamId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { matchesService } from "@/features/matches/api/matches.service";
import { SeasonShotChart } from "@/features/shot-chart/components/variants/SeasonShotChart";
import { teamsService } from "@/features/teams/api/teams.service";
import { TeamMatches } from "@/features/teams/components/detail/team-matches";
import { TeamRoster } from "@/features/teams/components/detail/team-roster";
import { TeamBreadcrumb } from "@/features/teams/components/detail/TeamBreadcrumb";
import { TeamHeader } from "@/features/teams/components/detail/TeamHeader";
import { PerGameStatsPanel } from "@/shared/components/domain/PerGameStatsPanel";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";

/**
 * Pre-build list for team detail: always empty. Returning `[]` opts the
 * route into ISR without pre-building it; without the export, `dynamicParams`
 * and `revalidate` below are inert. See docs/frontend.md, "Rendering
 * strategies".
 */
export function generateStaticParams() {
  return [];
}

export const dynamicParams = true;
// 5s because the match history is `ServerRevalidate.SCORES` (a live match's
// score so far) and the lowest revalidate in a route sets the frequency for
// the whole route. The team's own fetch keeps its 60 s in the Data Cache.
export const revalidate = 5;

/** Title and description from the team itself; a failed fetch throws, as in the page. */
export async function generateMetadata({
  params,
}: LocalePageProps<{ teamId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const teamId = parseRouteId(routeParams.teamId);
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: "teams" }),
    getTranslations({ locale, namespace: "common" }),
  ]);

  const team = await teamsService.getById(teamId).catch(handleServerError);

  // A team has no name of its own — the page titles it by club, and the badges
  // beside that are what distinguish one team of a club from the next.
  const name = [
    team.club.name,
    team.category,
    tCommon(`gender.${team.gender}`),
  ].join(" · ");

  return { title: name, description: t("meta", { name }) };
}

/** The team page. A failed fetch throws, so that Next keeps the last good copy. */
export default async function TeamDetailPage({
  params,
}: LocalePageProps<{ teamId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const teamId = parseRouteId(routeParams.teamId);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "teams" });

  const [team, matches, shots] = await Promise.all([
    teamsService.getById(teamId),
    teamsService.getMatches(teamId),
    matchesService.getShotsByTeamId(teamId),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      <TeamBreadcrumb team={team} />
      <TeamHeader team={team} />

      <PerGameStatsPanel stats={team.seasonStats} />

      <TeamRoster players={team.players} />

      <TeamMatches teamId={team.id} matches={matches} />

      <SeasonShotChart
        shots={shots}
        title={t("teamDetail.shotchartTitle")}
        description={t("teamDetail.shotchartDescription")}
      />
    </PageLayout>
  );
}
