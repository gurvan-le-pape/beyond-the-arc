import { expect, test } from "../fixtures";

test("leagues → league → committee → club → team", async ({ page }) => {
  await page.goto("/en/organizations/leagues");
  await page.getByRole("link", { name: /^Corse COR/ }).click();
  await expect(page).toHaveURL(/\/en\/organizations\/leagues\/\d+/);
  await expect(page.getByRole("heading", { name: "Corse", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "HAUTE-CORSE" }).click();
  await expect(page).toHaveURL(/\/en\/organizations\/committees\/\d+/);

  await page.getByRole("main").locator('a[href*="/organizations/clubs/"]').first().click();
  await expect(page).toHaveURL(/\/en\/organizations\/clubs\/\d+/);
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();

  await page.getByRole("main").locator('a[href*="/teams/"]').first().click();
  await expect(page).toHaveURL(/\/en\/teams\/\d+/);
  await expect(page.getByRole("heading", { name: "Roster" })).toBeVisible();
});

test("map renders", async ({ page }) => {
  await page.goto("/en/map");
  await expect(page.getByRole("heading", { name: "Clubs map" })).toBeVisible();
  await expect(page.locator("canvas").first()).toBeVisible();
});

test("clubs directory keeps its filters on a phone and drops the map", async ({ page, isMobile }) => {
  await page.goto("/en/organizations/clubs");
  await expect(page.getByRole("searchbox", { name: "Club name" })).toBeVisible();
  const map = page.getByText("Click a department to list its clubs, and again to clear it.");
  await (isMobile ? expect(map).toBeHidden() : expect(map).toBeVisible());
});
