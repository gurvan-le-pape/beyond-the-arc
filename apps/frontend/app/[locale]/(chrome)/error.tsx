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
 * It catches errors thrown while rendering client components, and a failed
 * server-side fetch of an ISR page (the detail pages): Next answers 500 with
 * an empty document, and the browser renders this card from the error in the
 * flight payload. A dynamic page's failed fetch never gets here:
 * `withServerErrorState` renders it as a card on the server.
 */
export default function ChromeError({ error, retry }: ErrorPageProps) {
  return <RouteErrorBoundary error={error} retry={retry} />;
}
