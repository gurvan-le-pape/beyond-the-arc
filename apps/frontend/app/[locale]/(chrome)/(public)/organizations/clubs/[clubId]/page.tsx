// apps/frontend/app/[locale]/(chrome)/(public)/organizations/clubs/[clubId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { clubsService } from "@/features/organizations/clubs/api/clubs.service";
import { ClubHeader } from "@/features/organizations/clubs/components/detail/ClubHeader";
import { ClubTeamsTable } from "@/features/organizations/clubs/components/detail/ClubTeamsTable";
import { OrganizationInfo } from "@/features/organizations/components/detail/OrganizationInfo";
import { OrganizationBreadcrumb } from "@/features/organizations/components/OrganizationBreadcrumb";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";

/**
 * Pre-build list for club detail: always empty. Returning `[]` opts the
 * route into ISR without pre-building it; without the export, `dynamicParams`
 * and `revalidate` below are inert. See docs/frontend.md, "Rendering
 * strategies".
 */
export function generateStaticParams() {
  return [];
}

export const dynamicParams = true;
export const revalidate = 3600;

/** Title and description from the club itself; a failed fetch throws, as in the page. */
export async function generateMetadata({
  params,
}: LocalePageProps<{ clubId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const clubId = parseRouteId(routeParams.clubId);
  const t = await getTranslations({ locale, namespace: "clubs" });

  const club = await clubsService.getById(clubId).catch(handleServerError);

  return {
    title: club.name,
    description: t("detail.meta", { name: club.name }),
  };
}

/** The club page. A failed fetch throws, so that Next keeps the last good copy. */
export default async function ClubPage({
  params,
}: LocalePageProps<{ clubId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const clubId = parseRouteId(routeParams.clubId);
  setRequestLocale(locale);

  // The club hardly changes, its teams' ranks move with every basket while
  // one plays: two requests, each kept as long as it holds.
  const [club, standings] = await Promise.all([
    clubsService.getById(clubId),
    clubsService.getStandings(clubId),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      <OrganizationBreadcrumb kind="clubs" current={club.name} />
      <ClubHeader club={club} standings={standings} />
      <OrganizationInfo address={club.address} ffbbUrl={club.ffbbUrl} />
      <ClubTeamsTable
        clubName={club.name}
        teams={club.teams}
        standings={standings}
      />
    </PageLayout>
  );
}
