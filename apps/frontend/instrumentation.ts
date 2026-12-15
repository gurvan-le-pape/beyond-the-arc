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
export function register() {
  Sentry.init({
    ...sentryOptions,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  });
}

export const onRequestError = Sentry.captureRequestError;
