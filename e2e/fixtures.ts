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
 * Every test fails on an uncaught exception in the page, and on a 5xx from
 * the frontend or the API, even when the page still renders something.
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
    await use(context);
    // A request still in flight when the test ends would make its
    // route.fetch throw "Test ended" outside any test, failing the run.
    await context.unrouteAll({ behavior: "ignoreErrors" });
  },
  page: async ({ page }, use) => {
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(`uncaught: ${error.message}`));
    page.on("response", (response) => {
      if (response.status() >= 500) {
        failures.push(`${response.status()} ${response.url()}`);
      }
    });
    await use(page);
    expect(failures, "errors while the test ran").toEqual([]);
  },
});

export { expect };
