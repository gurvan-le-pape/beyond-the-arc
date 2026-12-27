import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "./sentry.options";

/** Next calls it once when the server starts. */
export function register() {
  Sentry.init({
    ...sentryOptions,
    // Sentry's own default is "production", also on a developer's machine.
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  });
}

export const onRequestError = Sentry.captureRequestError;
