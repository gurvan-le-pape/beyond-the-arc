import { expect, test } from "../fixtures";

// The locale proxy (apps/frontend/proxy.ts) answers the bare domain: a visitor
// who types it lands on a localised home page, never on a 404.
test("the bare domain lands on a localised home page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/(en|fr)$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

// The language switcher keeps the reader where they were: same page, same
// filters, now in the other language.
test("switching language keeps the page and its filters", async ({ page, isMobile }) => {
  await page.goto("/en/championships?league=5");
  await expect(page.getByRole("heading", { name: "Corse" })).toBeVisible();

  await page.getByRole("button", { name: isMobile ? "Open menu" : "Settings" }).click();
  await page.getByRole("navigation", { name: "Language" }).getByRole("link", { name: "Français" }).click();

  await expect(page).toHaveURL(/\/fr\/championships\?league=5$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { name: "Corse" })).toBeVisible();
});
