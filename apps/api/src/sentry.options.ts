import type { ExhaustiveDataCollection, NodeOptions } from "@sentry/nestjs";

/** The Sentry options the server and the tests share. */
export const sentryOptions = {
  // Without it nothing is sent.
  dsn: process.env.SENTRY_DSN,
  // Sentry's own default is "production", also on a developer's machine.
  environment:
    process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
  release: process.env.GIT_SHA,

  // A caller's `baggage` header would otherwise put its own text in the reports.
  strictTraceContinuation: true,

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
} satisfies NodeOptions;
