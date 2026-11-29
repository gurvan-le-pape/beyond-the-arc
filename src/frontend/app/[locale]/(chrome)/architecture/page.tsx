// src/frontend/app/[locale]/(chrome)/architecture/page.tsx
import { Layers } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  SystemArchitecture,
  TechStacks,
} from "@/features/site/architecture/components";
import { PageHero, PageLayout } from "@/shared/components/layout";
import type { LocalePageProps } from "@/shared/types";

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
