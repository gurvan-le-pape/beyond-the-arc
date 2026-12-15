// apps/frontend/shared/providers/ThemeProvider.tsx
"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

interface ThemeProviderProps {
  readonly children: ReactNode;
}

/**
 * Theme provider — registers all supported themes.
 *
 * Adding a new theme:
 *  1. Define a CSS class block in globals.css (e.g. .sepia { ... }),
 *     including its `color-scheme`
 *  2. Add the name to the themes array below
 */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      // A first visit follows the device's light or dark setting; a theme
      // picked in the header then sticks.
      defaultTheme="system"
      themes={["light", "dark", "high-contrast"]}
      // Off because next-themes only maps "light" and "dark" to a
      // color-scheme and pins "light" on any other theme. Each theme's block
      // in globals.css declares its own instead.
      enableColorScheme={false}
    >
      {children}
    </NextThemesProvider>
  );
}
