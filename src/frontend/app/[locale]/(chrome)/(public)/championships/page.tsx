// src/frontend/app/[locale]/(chrome)/(public)/championships/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ChampionshipLevelTabs } from "@/features/competitions/championships/components/list/ChampionshipLevelTabs";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { Text } from "@/shared/components/typography/Text";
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
 * The championships listing, split into national, regional and departmental tabs.
 *
 * The active tab lives in `?tab=`, so it survives a reload and can be linked to.
 */
export default async function ChampionshipsPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "competitions" });

  return (
    <PageLayout>
      {/* The header's active section names the page, and the tabs start it;
          the heading exists so the document does not start at level 2 for a
          screen reader. It shares a wrapper with the tabs so it takes no slot
          in the column's spacing, and the tabs start where content starts on
          every other page. */}
      <div>
        <Text variant="pageTitle" className="sr-only">
          {t("title")}
        </Text>
        <ChampionshipLevelTabs />
      </div>
    </PageLayout>
  );
}
