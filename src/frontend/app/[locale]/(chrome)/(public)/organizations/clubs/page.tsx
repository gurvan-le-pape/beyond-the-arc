// src/frontend/app/[locale]/(chrome)/(public)/organizations/clubs/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ClubDirectory } from "@/features/organizations/clubs/components/list/club-directory";
import { OrganizationBreadcrumb } from "@/features/organizations/components/OrganizationBreadcrumb";
import { OrganizationListHeading } from "@/features/organizations/components/OrganizationListHeading";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the clubs listing.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "organizations" });

  return {
    title: tMeta("clubs.label"),
    description: tMeta("clubs.description"),
  };
}

/**
 * The clubs listing.
 *
 * Fetches nothing server-side — `ClubDirectory` is a client component on TanStack Query — so this shell prerenders as static.
 */
export default async function ClubsPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: "organizations" }),
    getTranslations({ locale, namespace: "common" }),
  ]);

  return (
    <PageLayout>
      <OrganizationBreadcrumb kind="clubs" />
      <OrganizationListHeading
        title={tCommon("sectionTitles.clubs")}
        summary={t("clubs.description")}
      />
      <ClubDirectory />
    </PageLayout>
  );
}
