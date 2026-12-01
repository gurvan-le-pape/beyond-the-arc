// src/frontend/app/[locale]/(chrome)/(public)/organizations/clubs/[clubId]/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { clubsService } from "@/features/organizations/clubs/api/clubs.service";
import { ClubHeader } from "@/features/organizations/clubs/components/detail/ClubHeader";
import { ClubTeamsTable } from "@/features/organizations/clubs/components/detail/ClubTeamsTable";
import { committeesService } from "@/features/organizations/committees/api/committees.service";
import { OrganizationInfo } from "@/features/organizations/components/detail/OrganizationInfo";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";
import { parseRouteId } from "@/shared/utils/parseRouteId";
import { withServerErrorMetadata } from "@/shared/utils/withServerErrorMetadata";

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

async function buildMetadata({
  params,
}: LocalePageProps<{ clubId: string }>): Promise<Metadata> {
  const routeParams = await params;
  const { locale } = routeParams;
  const clubId = parseRouteId(routeParams.clubId);
  const tMeta = await getTranslations({ locale, namespace: "clubs" });

  const club = await clubsService.getById(clubId).catch(handleServerError);

  return {
    title: club.name,
    description: tMeta("detail.meta", { name: club.name }),
  };
}

async function ClubPage({ params }: LocalePageProps<{ clubId: string }>) {
  const routeParams = await params;
  const { locale } = routeParams;
  const clubId = parseRouteId(routeParams.clubId);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "clubs" });
  const tOrganizations = await getTranslations({
    locale,
    namespace: "organizations",
  });

  // Every committee rather than the club's one: it runs alongside the club
  // instead of after it, and the list is the one the committees pages cache.
  const [club, committees] = await Promise.all([
    clubsService.getById(clubId),
    committeesService.getAll(),
  ]).catch(handleServerError);

  return (
    <PageLayout>
      <Breadcrumb
        items={[
          { label: tOrganizations("breadcrumb"), href: "/organizations" },
          {
            label: tOrganizations("clubs.label"),
            href: "/organizations/clubs",
          },
          { label: club.name, current: true },
        ]}
      />
      <ClubHeader
        club={club}
        committee={committees.find(
          (committee) => committee.id === club.committeeId,
        )}
      />
      <OrganizationInfo address={club.address} ffbbUrl={club.ffbbUrl} />
      <ClubTeamsTable
        clubName={club.name}
        teams={club.teams}
        title={t("detail.teamsTitle")}
        emptyMessage={t("noTeams")}
      />
    </PageLayout>
  );
}

export default withServerErrorState(ClubPage);

export const generateMetadata = withServerErrorMetadata(buildMetadata);
