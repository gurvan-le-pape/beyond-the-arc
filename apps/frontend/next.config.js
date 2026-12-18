const createNextIntlPlugin = require("next-intl/plugin");
const { withSentryConfig } = require("@sentry/nextjs/config");

const withNextIntl = createNextIntlPlugin("./i18n.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server (server.js + traced node_modules subset) so
  // the production image ships without the build toolchain.
  output: "standalone",
  // The frontend is its own project: the repo root holds another lockfile,
  // from which Next would otherwise infer the workspace root and nest the
  // standalone server under apps/frontend/. In the image the frontend is alone
  // at /app, so this only makes a local build match it.
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  // No `X-Powered-By: Next.js` on every response: a hint about the stack for
  // anyone probing it, and no use to a visitor.
  poweredByHeader: false,
  // The region and department outlines change only when the files are
  // replaced, which a deploy does: a browser may keep them a day. Next sends
  // public/ files with max-age=0 otherwise.
  async headers() {
    return [
      {
        source: "/geojson/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },
  // Every response waits for generateMetadata and puts the metadata in
  // <head>. By default Next streams it into <body> when it is not ready by
  // the time the shell flushes, so under load the same page came out in two
  // shapes, and hydrating one of them failed (React error #418) about once in
  // twenty cold loads. Our generateMetadata reads translations or the record
  // the page fetches anyway, so waiting for it costs little.
  htmlLimitedBots: /.*/,
  experimental: {
    // Keep the Data Cache and ISR pages in memory only. With the default
    // `true`, every cached fetch and every ISR render is also written under
    // `.next/` and nothing ever deletes it: ~340 KB per player page per
    // locale, across hundreds of thousands of players, in a container layer
    // with no size limit. Memory is the in-process LRU capped by
    // `cacheMaxMemorySize` (50 MB default), so eviction is by size instead
    // of by redeploy. See docs/frontend.md, "Where the server cache lives".
    isrFlushToDisk: false,
  },
};

module.exports = withSentryConfig(withNextIntl(nextConfig), {
  org: "gurvan-le-pape",
  project: "javascript-nextjs",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
});
