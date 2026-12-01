// src/frontend/app/[locale]/(chrome)/(public)/organizations/leagues/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { leaguesService } from "@/features/organizations/leagues/api/leagues.service";
import { LeaguesOverview } from "@/features/organizations/leagues/components/list/leagues-overview";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import { Breadcrumb } from "@/shared/components/navigation/Breadcrumb";
import { Text } from "@/shared/components/typography/Text";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

// Fetches server-side, so it stays out of the prerender pass - the image build
// has no backend. The league list is cached for 24h by `request`, so a render
// here is a cache read, not a query. So is the committee list, read only to
// count each league's committees.
export const dynamic = "force-dynamic";

/**
 * Metadata for the leagues listing.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "organizations" });

  return {
    title: tMeta("leagues.label"),
    description: tMeta("leagues.description"),
  };
}

async function LeaguesPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tCommon] = await Promise.all([
    getTranslations({ locale, namespace: "organizations" }),
    getTranslations({ locale, namespace: "common" }),
  ]);

  const leagues = await leaguesService.getAll().catch(handleServerError);
  const clubCount = leagues.reduce((sum, league) => sum + league.clubCount, 0);

  return (
    <PageLayout>
      <Breadcrumb
        items={[
          { label: t("breadcrumb"), href: "/organizations" },
          { label: t("leagues.label"), current: true },
        ]}
      />
      <div className="space-y-1">
        <Text variant="pageTitle">
          {tCommon("sectionTitles.regionalLeagues")}
        </Text>
        <Text variant="caption" as="p">
          {t("leagues.summary", {
            leagues: leagues.length,
            clubs: clubCount,
          })}
        </Text>
      </div>
      <LeaguesOverview leagues={leagues} />
    </PageLayout>
  );
}

export default withServerErrorState(LeaguesPage);
