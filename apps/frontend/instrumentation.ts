// apps/frontend/instrumentation.ts
import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "./sentry.options";

/**
 * Next's instrumentation hook: initialises Sentry once per server runtime,
 * Node and edge alike. `@sentry/nextjs` resolves to each runtime's own build,
 * so one call serves both.
 *
 * `environment` is set explicitly because @sentry/core defaults it to
 * "production", which would file local development errors with real ones.
 * SENTRY_ENVIRONMENT names a deployment that runs a production build without
 * being production; without it, NODE_ENV. Matches the backend.
 *
 * The browser is initialised by `instrumentation-client.ts`, which Next loads
 * on its own.
 */
export async function register() {
  Sentry.init({
    ...sentryOptions,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  });

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await keepNoCacheControls();
  }
}

/**
 * Stops Next from remembering the lifetime of every ISR page it has served.
 *
 * It keeps them in a map that nothing bounds or empties, and crawlers open a
 * new address with almost every request: the server ran out of memory after
 * about a million (https://github.com/vercel/next.js/issues/99335). Since Next
 * 16.4 each cached page carries its own lifetime, which Next prefers, so the
 * map is only a copy. Remove this once the installed Next bounds the map.
 */
async function keepNoCacheControls() {
  const { SharedCacheControls } =
    await import("next/dist/server/lib/incremental-cache/shared-cache-controls.external");
  const controls = SharedCacheControls["cacheControls"];
  controls.clear();
  controls.set = () => controls;
}

export const onRequestError = Sentry.captureRequestError;
