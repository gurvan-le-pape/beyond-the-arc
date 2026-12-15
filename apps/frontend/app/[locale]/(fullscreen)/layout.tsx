// apps/frontend/app/[locale]/(fullscreen)/layout.tsx
import { setRequestLocale } from "next-intl/server";

import { QuickSearch } from "@/features/search/components/quick-search";
import { Header } from "@/shared/components/layout/header/Header";
import { SkipLink } from "@/shared/components/layout/SkipLink";

interface FullscreenLayoutProps {
  readonly children: React.ReactNode;
  readonly params: Promise<{ locale: string }>;
}

/**
 * Chrome for routes that fill the viewport: header only, no footer, and the
 * page pinned to the screen height so the content below can take the rest.
 *
 * Only the clubs map uses it — it is a map application, not a document, and a
 * footer under it would either be unreachable or shrink the map. Everything
 * else belongs in `(chrome)`.
 *
 * It calls `setRequestLocale` itself, like every server layout and page; see
 * `[locale]/layout.tsx` for why.
 */
export default async function FullscreenLayout({
  children,
  params,
}: FullscreenLayoutProps) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="flex flex-col h-screen overflow-hidden surface-base">
      <SkipLink />
      <Header search={<QuickSearch />} />
      {children}
    </div>
  );
}
