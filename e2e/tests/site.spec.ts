import { expect, test } from "../fixtures";

// The locale proxy (src/frontend/proxy.ts) answers the bare domain: a visitor
// who types it lands on a localised home page, never on a 404.
test("the bare domain lands on a localised home page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/(en|fr)$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
