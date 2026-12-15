// apps/frontend/app/[locale]/(chrome)/(public)/championships/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ChampionshipLevelTabs } from "@/features/competitions/championships/components/list/ChampionshipLevelTabs";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the championships listing.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "competitions" });

  return { title: t("title"), description: t("description") };
}

/**
 * The championships listing, split into regional and departmental tabs.
 *
 * The active tab lives in `?tab=`, so it survives a reload and can be linked to.
 */
export default async function ChampionshipsPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "competitions" });

  return (
    <PageLayout hiddenTitle={t("title")}>
      <ChampionshipLevelTabs />
    </PageLayout>
  );
}
