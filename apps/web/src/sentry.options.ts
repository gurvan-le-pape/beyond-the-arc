import type { ExhaustiveDataCollection } from "@sentry/nextjs";

/**
 * The Sentry options the server and the browser share.
 *
 * The DSN is a public value: the browser receives it anyway.
 */
export const sentryOptions = {
  dsn: "https://174ddf843e686ddcc585076640c1e384@o4511179148230656.ingest.de.sentry.io/4511179315937360",

  // No personal data. Sentry collects every category left out, so each is named, and
  // the type fails the build when an update adds one.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 5,
  } satisfies ExhaustiveDataCollection,
};
