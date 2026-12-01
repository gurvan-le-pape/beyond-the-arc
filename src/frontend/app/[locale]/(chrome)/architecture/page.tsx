// src/frontend/app/[locale]/(chrome)/architecture/page.tsx
import { Layers } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { SystemArchitecture } from "@/features/site/architecture/components/system-architecture";
import { TechStacks } from "@/features/site/architecture/components/tech-stacks";
import { PageHero } from "@/shared/components/layout/PageHero";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the architecture page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "landing" });

  return {
    title: tMeta("architecture.title"),
    description: tMeta("architecture.subtitle"),
  };
}

/**
 * The architecture page: the stack, the diagram of a page request and of the
 * match data, and three facts about how it runs.
 */
export default async function ArchitecturePage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "landing" });

  return (
    <PageLayout>
      <PageHero
        title={t("architecture.title")}
        lead={t("architecture.subtitle")}
        icon={Layers}
      />

      <TechStacks />
      <SystemArchitecture />
    </PageLayout>
  );
}
