import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A server with the node_modules it uses, so the image ships without the build tools.
  output: "standalone",
  // The repository root holds another lockfile, from which Next would infer the root.
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  redirects: () =>
    Promise.resolve([{ source: "/", destination: "/en", permanent: false }]),
};

// Uploads the source maps when SENTRY_AUTH_TOKEN is set (docker/web/Dockerfile).
export default withSentryConfig(nextConfig, {
  org: "gurvan-le-pape",
  project: "javascript-nextjs",
  silent: !process.env.CI,
  telemetry: false,
  // Names the commit in every report, the browser's included.
  release: { name: process.env.GIT_SHA, create: false, finalize: false },
  // Fails the build: Docker would keep a build whose source maps never reached Sentry.
  errorHandler: (error) => {
    throw error;
  },
});
