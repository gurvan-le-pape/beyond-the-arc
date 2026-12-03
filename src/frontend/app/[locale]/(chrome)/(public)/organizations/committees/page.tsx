// src/frontend/app/[locale]/(chrome)/(public)/organizations/committees/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { committeesService } from "@/features/organizations/committees/api/committees.service";
import { CommitteesOverview } from "@/features/organizations/committees/components/list/committees-overview";
import { OrganizationBreadcrumb } from "@/features/organizations/components/OrganizationBreadcrumb";
import { OrganizationListHeading } from "@/features/organizations/components/OrganizationListHeading";
import { leaguesService } from "@/features/organizations/leagues/api/leagues.service";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

// Fetches server-side, so it stays out of the prerender pass - the image build
// has no backend. The committee and league lists are cached for 24h by
// `request`, so a render here is a cache read, not a query.
export const dynamic = "force-dynamic";

/**
 * Metadata for the committees listing.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "organizations" });

  return {
    title: tMeta("committees.label"),
    description: tMeta("committees.description"),
  };
}

async function CommitteesPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: "organizations" }),
    getTranslations({ locale, namespace: "common" }),
  ]);

  const [committees, leagues] = await Promise.all([
    committeesService.getAll(),
    leaguesService.getAll(),
  ]).catch(handleServerError);
  const regionNames = Object.fromEntries(
    leagues.map((league) => [league.id, league.region.name]),
  );

  return (
    <PageLayout>
      <OrganizationBreadcrumb kind="committees" />
      <OrganizationListHeading
        title={tCommon("sectionTitles.departmentalCommittees")}
        summary={t("committees.summary", {
          committees: committees.length,
          leagues: leagues.length,
        })}
      />
      <CommitteesOverview committees={committees} regionNames={regionNames} />
    </PageLayout>
  );
}

export default withServerErrorState(CommitteesPage);
