// apps/frontend/app/[locale]/(chrome)/(public)/organizations/leagues/[leagueId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { championshipsService } from "@/features/competitions/championships/api/championships.service";
import { ChampionshipMatrixSection } from "@/features/competitions/championships/components/ChampionshipMatrixSection";
import { committeesService } from "@/features/organizations/committees/api/committees.service";
import { OrganizationInfo } from "@/features/organizations/components/detail/OrganizationInfo";
import { SearchableLinkList } from "@/features/organizations/components/detail/SearchableLinkList";
import { OrganizationBreadcrumb } from "@/features/organizations/components/OrganizationBreadcrumb";
import { leaguesService } from "@/features/organizations/leagues/api/leagues.service";
import { LeagueHeader } from "@/features/organizations/leagues/components/detail/LeagueHeader";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { CompetitionLevel } from "@/shared/constants/competitionLevels";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";

/**
 * Pre-build list for league detail: always empty. Returning `[]` opts the
 * route into ISR without pre-building it; without the export, `dynamicParams`
 * and `revalidate` below are inert. See docs/frontend.md, "Rendering
 * strategies".
 */
export function generateStaticParams() {
  return [];
}

export const dynamicParams = true;
export const revalidate = 3600;

/** Title and description from the league itself; a failed fetch throws, as in the page. */
export async function generateMetadata({
  params,
}: LocalePageProps<{ leagueId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const leagueId = parseRouteId(routeParams.leagueId);
  const t = await getTranslations({ locale, namespace: "organizations" });

  const league = await leaguesService
    .getById(leagueId)
    .catch(handleServerError);

  // The place name, as the page's heading and breadcrumb give it; the
  // federation's own name is the scraped upper-case form ("ISERE").
  const placeName = league.region.name;

  return {
    title: placeName,
    description: t("leagueMeta", { name: placeName }),
  };
}

/** The league page. A failed fetch throws, so that Next keeps the last good copy. */
export default async function LeaguePage({
  params,
}: LocalePageProps<{ leagueId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const leagueId = parseRouteId(routeParams.leagueId);
  setRequestLocale(locale);

  const tCommon = await getTranslations({ locale, namespace: "common" });

  const [league, championships, committees] = await Promise.all([
    leaguesService.getById(leagueId),
    championshipsService.getAll({
      level: CompetitionLevel.REGIONAL,
      leagueId,
    }),
    committeesService.getAll({ leagueId }),
  ]).catch(handleServerError);

  const placeName = league.region.name;

  return (
    <PageLayout>
      <OrganizationBreadcrumb kind="leagues" current={placeName} />
      <LeagueHeader league={league} championshipCount={championships.length} />
      <OrganizationInfo address={league.address} ffbbUrl={league.ffbbUrl} />
      <SearchableLinkList
        items={committees}
        title={tCommon("sectionTitles.departmentalCommittees")}
        basePath="/organizations/committees"
        showSearch={false}
      />
      <ChampionshipMatrixSection
        championships={championships}
        organiserName={placeName}
        tone="regional"
      />
    </PageLayout>
  );
}
