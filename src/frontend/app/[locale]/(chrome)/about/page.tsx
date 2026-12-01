// src/frontend/app/[locale]/(chrome)/about/page.tsx
import { Target } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AboutData } from "@/features/site/about/components/AboutData";
import { AboutStack } from "@/features/site/about/components/AboutStack";
import { statsService } from "@/features/stats/api/stats.service";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageHero } from "@/shared/components/layout/PageHero";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

// Fetches server-side, so it stays out of the prerender pass - the image build
// has no backend. The counts are cached by `request`, so a render here is a
// cache read, not a query.
export const dynamic = "force-dynamic";

/**
 * Metadata for the about page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "landing" });

  return { title: tMeta("about.title"), description: tMeta("about.intro") };
}

/**
 * The about page: what the project is, which of its data is real and which is
 * simulated, and how it is built.
 *
 * The counts come from `/stats`, so they follow the data rather than going
 * stale in the copy.
 */
async function AboutPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "landing" });

  const stats = await statsService.getStats().catch(handleServerError);

  return (
    <PageLayout contentClassName="max-w-3xl">
      <PageHero
        title={t("about.title")}
        lead={t("about.intro")}
        icon={Target}
      />

      <div className="space-y-6">
        <AboutData stats={stats} />
        <AboutStack />
      </div>
    </PageLayout>
  );
}

export default withServerErrorState(AboutPage);
