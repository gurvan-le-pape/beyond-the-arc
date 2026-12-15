// apps/frontend/app/[locale]/(chrome)/(public)/search/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SearchTabs } from "@/features/search/components/search-tabs";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the search page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });

  return { title: t("title"), description: t("description") };
}

/**
 * The search page: one tab each for players, teams and matches.
 *
 * Each tab owns its own filters and query, so switching tabs does not carry state across.
 */
export default async function SearchPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "search" });

  return (
    <PageLayout hiddenTitle={t("title")}>
      <SearchTabs />
    </PageLayout>
  );
}
