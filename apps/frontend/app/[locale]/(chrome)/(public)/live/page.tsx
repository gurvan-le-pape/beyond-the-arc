// apps/frontend/app/[locale]/(chrome)/(public)/live/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { MatchDay } from "@/features/matches/components/list/match-day";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the day's matches.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "matches.day" });

  return { title: t("title"), description: t("description") };
}

/**
 * The day's matches, live ones first in mind: every championship playing
 * today, followed as it is played. The page is a shell; the matches are read
 * in the browser, where today is known.
 */
export default async function LivePage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "matches.day" });

  return (
    <PageLayout hiddenTitle={t("title")}>
      <MatchDay />
    </PageLayout>
  );
}
