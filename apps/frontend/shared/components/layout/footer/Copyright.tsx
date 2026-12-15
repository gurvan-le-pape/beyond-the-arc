// apps/frontend/shared/components/layout/footer/Copyright.tsx
"use client";

import { useTranslations } from "next-intl";

/**
 * The footer's copyright line, the one part of it rendered on the client.
 * `new Date()` in a server component runs when the page renders, which for a
 * prerendered route is the build, freezing the year into the output; read
 * here, it is the visitor's year.
 */
export function Copyright() {
  const t = useTranslations("navigation.footer");

  return t("copyright", {
    year: new Date().getFullYear(),
    name: "Gurvan LE PAPE",
  });
}
