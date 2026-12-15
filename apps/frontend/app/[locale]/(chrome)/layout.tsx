// apps/frontend/app/[locale]/(chrome)/layout.tsx
import { setRequestLocale } from "next-intl/server";

import { QuickSearch } from "@/features/search/components/quick-search";
import { Footer } from "@/shared/components/layout/footer/Footer";
import { Header } from "@/shared/components/layout/header/Header";
import { SkipLink } from "@/shared/components/layout/SkipLink";

interface ChromeLayoutProps {
  readonly children: React.ReactNode;
  readonly params: Promise<{ locale: string }>;
}

/**
 * Site chrome — header, footer and the page background — for every route
 * except the full-viewport map.
 *
 * This lives in a layout rather than in `PageLayout` so that anything Next
 * renders *instead of* a page still renders inside the shell: `error.tsx`,
 * `not-found.tsx` and any future `loading.tsx`. Pages contribute only their
 * `<main>`, which `PageLayout` provides.
 *
 * It calls `setRequestLocale` itself, like every server layout and page; see
 * `[locale]/layout.tsx` for why.
 */
export default async function ChromeLayout({
  children,
  params,
}: ChromeLayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="flex flex-col min-h-screen surface-base">
      <SkipLink />
      <Header search={<QuickSearch />} />
      {children}
      <Footer />
    </div>
  );
}
