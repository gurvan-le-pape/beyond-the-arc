// src/frontend/locales.ts

/**
 * The locale set, defined once.
 *
 * `navigation.ts`'s routing config, `i18n.ts`, the `[locale]` layout and
 * `sitemap.ts` all derive from here rather than restating the set. Adding a
 * locale to some copies and not others fails loudly in some and silently in
 * others, which is the worst combination: the sitemap simply omits the new
 * locale and nothing reports it.
 *
 * This file has no imports on purpose. It is read by the Next.js runtime, by
 * the middleware, and by `scripts/check-message-parity.mts`, which reads it as
 * text — so it must stay free of path aliases and of anything that is not
 * erasable.
 */
export const LOCALES = ["en", "fr"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
