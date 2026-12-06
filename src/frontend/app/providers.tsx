// src/frontend/app/providers.tsx
"use client";

import { useLocale } from "next-intl";
import { I18nProvider } from "react-aria-components";

import { QueryProvider } from "@/shared/providers/QueryProvider";
import { ThemeProvider } from "@/shared/providers/ThemeProvider";

interface ProvidersProps {
  readonly children: React.ReactNode;
}

/**
 * The client-side provider tree: TanStack Query outside, theme inside, and
 * React Aria told the page's locale.
 *
 * Exists as its own `"use client"` module so the root layout can stay a server
 * component — importing the providers directly there would pull the whole
 * document shell into the client bundle.
 *
 * Without `I18nProvider`, React Aria takes `navigator.language` in the browser
 * and `en-US` on the server: the strings it writes itself (a combobox
 * chevron's name, a modal's hidden Dismiss button, its announcements) would
 * follow the visitor's browser rather than the page, and the server's HTML
 * would differ from the client's.
 */
export function Providers({ children }: ProvidersProps) {
  const locale = useLocale();

  return (
    <I18nProvider locale={locale}>
      <QueryProvider>
        <ThemeProvider>{children}</ThemeProvider>
      </QueryProvider>
    </I18nProvider>
  );
}
