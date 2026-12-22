import { defineConfig, devices } from "@playwright/test";

/**
 * The journeys run against the production images that scripts/ci/boot-check.sh
 * starts, over a database that scripts.e2e_seed filled with one league's season,
 * then on main against staging (scripts/ci/staging-check.sh).
 *
 * No retries: a test that fails once is a defect, of the app or of the test,
 * to find and fix, never to run again until it passes.
 */
export default defineConfig({
  testDir: "./tests",
  forbidOnly: true,
  retries: 0,
  workers: 4,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    locale: "en-GB",
    timezoneId: "Europe/Paris",
    // A trace records request headers, the Access token's among them.
    trace: process.env.E2E_ACCESS_CLIENT_ID ? "off" : "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
