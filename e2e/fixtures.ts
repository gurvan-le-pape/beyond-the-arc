import { test as base, expect } from "@playwright/test";

/**
 * The frontend's browser bundle calls the API at the URL it was built with
 * (NEXT_PUBLIC_API_URL), which the test network cannot reach: a pull request
 * builds with a placeholder, main with production's, which is relative (`/api`)
 * and so resolves against the site under test. E2E_PUBLIC_API_URL names that
 * URL and E2E_API_URL the backend under test; requests to the first are
 * answered from the second.
 */
const publicApiUrlSetting = process.env.E2E_PUBLIC_API_URL;
const apiUrl = process.env.E2E_API_URL;

/**
 * The Cloudflare Access service token that lets the journeys into staging.
 * Unset against any other site.
 */
const accessClientId = process.env.E2E_ACCESS_CLIENT_ID;
const accessClientSecret = process.env.E2E_ACCESS_CLIENT_SECRET;

/**
 * Every test fails on an uncaught exception in the page, on a 5xx from the
 * frontend or the API, and on a 4xx from the API, even when the page still
 * renders something. A 4xx from the API means the page sent something the API
 * refuses, such as a page size past its cap: a journey that merely passes over
 * that part of the page would otherwise never notice.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    const publicApiUrl =
      publicApiUrlSetting && new URL(publicApiUrlSetting, baseURL).href.replace(/\/$/, "");
    if (publicApiUrl && apiUrl && publicApiUrl !== apiUrl) {
      await context.route(`${publicApiUrl}/**`, async (route) => {
        const response = await route.fetch({
          url: route.request().url().replace(publicApiUrl, apiUrl),
        });
        await route.fulfill({
          response,
          headers: { ...response.headers(), "access-control-allow-origin": "*" },
        });
      });
    }
    if (accessClientId && accessClientSecret) {
      // On the site's own requests only: the map's tiles come from another
      // origin, which must not receive the token.
      await context.route(`${new URL(baseURL!).origin}/**`, async (route) => {
        const headers = route.request().headers();
        // Cloudflare blocks an address past 30 player and match pages in 10 s,
        // and a page of links prefetches more than that: 82 in one run, against
        // 8 visits. A link whose prefetch failed still loads when clicked.
        if (headers["next-router-prefetch"]) return route.abort();
        await route.continue({
          headers: {
            ...headers,
            "cf-access-client-id": accessClientId,
            "cf-access-client-secret": accessClientSecret,
          },
        });
      });
    }
    await use(context);
    // A request still in flight when the test ends would make its
    // route.fetch throw "Test ended" outside any test, failing the run.
    await context.unrouteAll({ behavior: "ignoreErrors" });
  },
  page: async ({ page }, use) => {
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(`uncaught: ${error.message}`));
    page.on("response", (response) => {
      const status = response.status();
      const isApi = new URL(response.url()).pathname.startsWith("/api/");
      if (status >= 500 || (status >= 400 && isApi)) {
        failures.push(`${status} ${response.url()}`);
      }
    });
    await use(page);
    expect(failures, "errors while the test ran").toEqual([]);
  },
});

export { expect };
