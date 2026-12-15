// apps/frontend/sentry.options.ts
import type { BrowserOptions } from "@sentry/nextjs";

/**
 * The Sentry options every runtime shares: the server and edge init in
 * `instrumentation.ts`, the browser init in `instrumentation-client.ts`. Each
 * adds its own `environment`, because the browser cannot read a server
 * variable.
 *
 * The DSN is a literal: it is a public value (the browser bundle carries it
 * anyway), and no deployment passes the frontend a `SENTRY_DSN`.
 */
export const sentryOptions = {
  dsn: "https://174ddf843e686ddcc585076640c1e384@o4511179148230656.ingest.de.sentry.io/4511179315937360",

  // Send logs to Sentry.
  enableLogs: true,

  // Never send default PII (visitor IP addresses, cookies, request and
  // response headers and bodies) to Sentry: this is a public site with an EU
  // audience and error tracking needs no personal data. Matches the backend.
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#sendDefaultPii
  sendDefaultPii: false,
} satisfies BrowserOptions;
