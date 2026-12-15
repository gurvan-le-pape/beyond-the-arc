// apps/frontend/app/[locale]/(chrome)/(public)/organizations/page.tsx
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { OrganizationTypes } from "@/features/organizations/components/OrganizationTypes";
import { statsService } from "@/features/stats/api/stats.service";
import { withServerErrorState } from "@/shared/components/feedback/withServerErrorState";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";
import { handleServerError } from "@/shared/utils/handleServerError";

// Fetches server-side, so it stays out of the prerender pass - the image build
// has no backend. The counts are cached by `request`, so a render here is a
// cache read, not a query.
export const dynamic = "force-dynamic";

/**
 * Metadata for the organisations landing page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "organizations" });

  return { title: t("title"), description: t("subtitle") };
}

async function OrganizationsPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "organizations" });

  const stats = await statsService.getStats().catch(handleServerError);

  return (
    <PageLayout centered hiddenTitle={t("title")}>
      <OrganizationTypes stats={stats} />
    </PageLayout>
  );
}

export default withServerErrorState(OrganizationsPage);
