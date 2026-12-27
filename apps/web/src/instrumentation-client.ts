import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "./sentry.options";

const productionHosts = ["beyondthearc.app", "www.beyondthearc.app"];
const host = window.location.hostname;

Sentry.init({
  ...sentryOptions,
  // One image runs on every host, so the browser names its environment by its address.
  environment: productionHosts.includes(host) ? "production" : host,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
