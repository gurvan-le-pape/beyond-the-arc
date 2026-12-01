// src/frontend/app/[locale]/(chrome)/(public)/teams/[teamId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { matchesService } from "@/features/matches/api/matches.service";
import { SeasonShotChart } from "@/features/shot-chart/components/variants/SeasonShotChart";
import { PerGameStatsPanel } from "@/features/stats/components/PerGameStatsPanel";
import { teamsService } from "@/features/teams/api/teams.service";
import { TeamMatches } from "@/features/teams/components/detail/team-matches";
import { TeamRoster } from "@/features/teams/components/detail/team-roster";
import { TeamHeader } from "@/features/teams/components/detail/TeamHeader";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";
import { formatTeamName } from "@/shared/utils/teamName";
import { withServerErrorMetadata } from "@/shared/utils/withServerErrorMetadata";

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
// 60s because every fetch here is `ServerRevalidate.LIVE` and the lowest
// revalidate in a route sets the frequency for the whole route.
export const revalidate = 60;

async function buildMetadata({
  params,
}: LocalePageProps<{ teamId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const teamId = parseRouteId(routeParams.teamId);
  const [tCommon, tMeta] = await Promise.all([
    getTranslations({ locale, namespace: "common" }),
    getTranslations({ locale, namespace: "teams" }),
  ]);

  const team = await teamsService.getById(teamId).catch(handleServerError);

  // A team has no name of its own — the page titles it by club, and the badges
  // beside that are what distinguish one team of a club from the next.
  const name = [
    team.club.name,
    team.category,
    tCommon(`gender.${team.gender}`),
  ].join(" · ");

  return { title: name, description: tMeta("meta", { name }) };
}

async function TeamDetailPage({ params }: LocalePageProps<{ teamId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const teamId = parseRouteId(routeParams.teamId);
  setRequestLocale(locale);
  const [t, tOrganizations] = await Promise.all([
    getTranslations({ locale, namespace: "teams" }),
    getTranslations({ locale, namespace: "organizations" }),
  ]);

  const [team, matchHistory, shots] = await Promise.all([
    teamsService.getById(teamId),
    teamsService.getMatches(teamId),
    matchesService.getShotsByTeamId(teamId),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      {/* A team belongs to its club, so its trail continues the club's. */}
      <Breadcrumb
        items={[
          { label: tOrganizations("breadcrumb"), href: "/organizations" },
          {
            label: tOrganizations("clubs.label"),
            href: "/organizations/clubs",
          },
          {
            label: team.club.name,
            href: `/organizations/clubs/${team.club.id}`,
          },
          {
            label: formatTeamName(team.club.name, team.number),
            current: true,
          },
        ]}
      />
      <TeamHeader team={team} />

      <PerGameStatsPanel stats={team.seasonStats} />

      <TeamRoster players={team.players} />

      <TeamMatches team={team} matches={matchHistory.matches} />

      <SeasonShotChart
        shots={shots}
        title={t("teamDetail.shotchartTitle")}
        description={t("teamDetail.shotchartDescription")}
      />
    </PageLayout>
  );
}

export default withServerErrorState(TeamDetailPage);

export const generateMetadata = withServerErrorMetadata(buildMetadata);
