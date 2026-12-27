import "../globals.css";

import type { Metadata } from "next";

import { messages } from "../../messages";

export const metadata: Metadata = { title: "Beyond The Arc" };

// Any other first segment is "not found".
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(messages).map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;

  return (
    <html lang={locale} className="scheme-light-dark">
      <body>{children}</body>
    </html>
  );
}
