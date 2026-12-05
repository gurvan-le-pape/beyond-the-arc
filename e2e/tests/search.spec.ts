import { expect, test } from "../fixtures";

test("quick search finds a club", async ({ page }) => {
  await page.goto("/en");
  await page.getByRole("button", { name: "Find by name" }).first().click();
  await page.getByPlaceholder("Club, team or player").fill("porto vecchio");
  const results = page.getByRole("listbox", { name: "Results" });
  await results.getByRole("group", { name: "Clubs" }).getByRole("option").first().click();
  await expect(page).toHaveURL(/\/en\/organizations\/clubs\/\d+/);
});

test("French locale renders", async ({ page }) => {
  await page.goto("/fr");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
