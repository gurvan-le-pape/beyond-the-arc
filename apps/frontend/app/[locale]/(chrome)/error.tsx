// apps/frontend/app/[locale]/(chrome)/error.tsx
"use client";

import { RouteErrorBoundary } from "@/shared/components/feedback/RouteErrorBoundary";
import type { ErrorPageProps } from "@/shared/types/PageProps";

/**
 * The boundary for every chrome route — home, about, product, architecture,
 * docs and every data page under `(public)`, which has no layout of its own.
 * It renders inside `(chrome)/layout.tsx`, so the header, footer and page
 * background survive the error.
 *
 * Scope worth knowing: this catches client-side navigations into these routes
 * and errors thrown while rendering their client components. A data page's
 * failed server-side fetch is turned into an error state by
 * `withServerErrorState` before it gets here; anything else a server render
 * throws before any HTML is flushed still produces the whole-document
 * `global-error` page. Flushing a shell first (a `<Suspense>` boundary above
 * the data fetch) is what would change that.
 */
export default function ChromeError({ error, reset }: ErrorPageProps) {
  return <RouteErrorBoundary error={error} retry={reset} />;
}
