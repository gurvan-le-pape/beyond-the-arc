// src/frontend/app/[locale]/(chrome)/(public)/organizations/clubs/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ClubDirectory } from "@/features/organizations/clubs/components/list/club-directory";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";
import { Text } from "@/shared/components/typography/Text";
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
      <Breadcrumb
        items={[
          { label: t("breadcrumb"), href: "/organizations" },
          { label: t("clubs.label"), current: true },
        ]}
      />
      <div className="space-y-1">
        <Text variant="pageTitle">{tCommon("sectionTitles.clubs")}</Text>
        <Text variant="caption" as="p">
          {t("clubs.description")}
        </Text>
      </div>
      <ClubDirectory />
    </PageLayout>
  );
}
