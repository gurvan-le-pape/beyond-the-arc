// src/frontend/app/[locale]/(chrome)/product/page.tsx
import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ProductFeatures } from "@/features/site/product/components/product-features";
import { ProductHighlights } from "@/features/site/product/components/ProductHighlights";
import { PageHero } from "@/shared/components/layout/PageHero";
import { PageLayout } from "@/shared/components/layout/PageLayout";
import type { LocalePageProps } from "@/shared/types/PageProps";

/**
 * Metadata for the product page.
 */
export async function generateMetadata({
  params,
}: LocalePageProps): Promise<Metadata> {
  const { locale } = await params;
  const tMeta = await getTranslations({ locale, namespace: "landing" });

  return {
    title: tMeta("product.title"),
    description: tMeta("product.subtitle"),
  };
}

/**
 * The product page: the feature grid and the highlights beneath it.
 */
export default async function ProductPage({ params }: LocalePageProps) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "landing" });

  return (
    <PageLayout>
      <PageHero
        title={t("product.title")}
        lead={t("product.subtitle")}
        icon={Sparkles}
      />

      <ProductFeatures />
      <ProductHighlights />
    </PageLayout>
  );
}
