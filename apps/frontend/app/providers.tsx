// apps/frontend/app/providers.tsx
"use client";

import { useLocale } from "next-intl";
import { I18nProvider, RouterProvider } from "react-aria-components";

import { getPathname, useRouter } from "@/navigation";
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
 *
 * `RouterProvider` sends React Aria's links (a `ListBoxItem` with an `href`)
 * through next-intl's router, so a click navigates on the client like a
 * `Link` does. Their hrefs are written without the locale, as `Link`'s are;
 * `useHref` gives the rendered `<a>` the prefixed path, so opening one in a
 * new tab lands on the right page.
 */
export function Providers({ children }: ProvidersProps) {
  const locale = useLocale();
  const router = useRouter();

  return (
    <I18nProvider locale={locale}>
      <RouterProvider
        navigate={(href) => router.push(href)}
        useHref={(href) => getPathname({ href, locale })}
      >
        <QueryProvider>
          <ThemeProvider>{children}</ThemeProvider>
        </QueryProvider>
      </RouterProvider>
    </I18nProvider>
  );
}
