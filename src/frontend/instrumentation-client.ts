// src/frontend/instrumentation-client.ts
// Initialises Sentry in the browser; Next loads this file on every page.

import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "./sentry.options";

// The hostnames production serves. One bundle is built and served from every
// host that runs the image, so the browser's environment cannot come from a
// build variable the way the server's does (SENTRY_ENVIRONMENT): a production
// build is `production` on these names and takes the hostname anywhere else
// (lab.beyondthearc.app, rehearsal.beyondthearc.app, localhost).
const productionHosts = new Set(["beyondthearc.app", "www.beyondthearc.app"]);

function sentryEnvironment(): string {
  if (process.env.NODE_ENV !== "production") return process.env.NODE_ENV;
  const host = window.location.hostname;
  return productionHosts.has(host) ? "production" : host;
}

Sentry.init({
  ...sentryOptions,
  // Set explicitly: @sentry/core would default it to "production".
  environment: sentryEnvironment(),
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
