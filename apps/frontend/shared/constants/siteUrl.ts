// apps/frontend/shared/constants/siteUrl.ts

/**
 * The site's own origin, e.g. `https://beyondthearc.app`, from `FRONTEND_URL`.
 * Server-side only: the variable has no `NEXT_PUBLIC_` prefix.
 *
 * `undefined` where it is not set, which is a local `next build`: every image
 * build sets it (`scripts/ci/build-images.sh` refuses to run without it). A
 * caller that cannot work without it, like the sitemap, throws.
 */
export const SITE_URL = process.env.FRONTEND_URL;
