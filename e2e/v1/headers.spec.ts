import { expect, test } from "../fixtures";

/** Written again rather than read from the file they are set in: a change there is one here. */
const headers = {
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "x-xss-protection": "0",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000",
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // Sentry, which the browser reports its errors to.
    "connect-src 'self' https://o4511179148230656.ingest.de.sentry.io",
    "worker-src 'self' blob:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
};

for (const [name, path, status] of [
  ["a page", "/en", 200],
  ["a page that does not exist", "/en/no-such-page", 404],
  ["the API", "/api/health/live", 200],
] as const) {
  test(`${name} carries the six security headers`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(status);
    expect(response!.headers()).toMatchObject(headers);
  });
}

test("the content policy blocks nothing the site needs, and the map tiles it does not", async ({
  context,
}) => {
  // Only what the policy lets out reaches these: nothing leaves the test.
  const reports: string[] = [];
  await context.route(/\.sentry\.io\//, (route) => {
    reports.push(route.request().postData() ?? "");
    return route.fulfill({ json: {} });
  });
  let tiles = 0;
  await context.route("https://tile.openstreetmap.org/**", (route) => {
    tiles += 1;
    return route.fulfill({ status: 200 });
  });

  // A page of its own: the shared one fails its test on the error thrown below.
  const page = await context.newPage();
  const refused: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) refused.push(message.text());
  });
  for (const path of ["/en", "/fr"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }

  // The browser's own error reports, sent to Sentry's address without a relay.
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error("thrown by the journey");
    });
  });
  await expect.poll(() => reports.join()).toContain("thrown by the journey");
  expect(refused, "refused by the content policy").toEqual([]);

  await page.evaluate(() =>
    fetch("https://tile.openstreetmap.org/0/0/0.png", { mode: "no-cors" }).catch(() => undefined),
  );
  expect(tiles).toBe(0);
  await expect.poll(() => refused.length).toBeGreaterThan(0);
});
