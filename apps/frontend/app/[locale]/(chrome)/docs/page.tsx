// apps/frontend/app/[locale]/(chrome)/docs/page.tsx
"use client";

import { BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";

import { DocsChapters } from "@/features/site/docs/components/docs-chapters";
import { DocsQuickLinks } from "@/features/site/docs/components/docs-quick-links";
import { PageHero } from "@/shared/components/layout/PageHero";
import { PageLayout } from "@/shared/components/layout/PageLayout";

/**
 * The documentation page: quick links and the collapsible chapters.
 *
 * A **client component**, so its metadata lives in the sibling `layout.tsx`: a
 * client component cannot export `generateMetadata`.
 */
export default function DocsPage() {
  const t = useTranslations("landing");

  return (
    <PageLayout>
      <PageHero
        title={t("docs.title")}
        lead={t("docs.intro")}
        icon={BookOpen}
      />

      <DocsQuickLinks />
      <DocsChapters />
    </PageLayout>
  );
}
