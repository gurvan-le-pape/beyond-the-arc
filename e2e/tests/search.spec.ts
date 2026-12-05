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

test("the club filter picks a club, shows it and clears it", async ({ page }) => {
  await page.goto("/en/search?tab=teams");
  await page.getByRole("button", { name: "Clubs All clubs" }).click();
  await page.getByRole("searchbox", { name: "Clubs" }).fill("porto vecchio");
  // The list shows every club until the debounced search answers: wait for it.
  const club = page.getByRole("option", { name: /PORTO VECCHIO/ }).first();
  const name = (await club.textContent())?.trim() ?? "";
  await club.click();

  await expect(page).toHaveURL(/[?&]club=\d+/);
  const field = page.getByRole("button", { name: `Clubs ${name}` });
  await expect(field).toBeFocused();
  await expect(page.getByRole("main").locator('a[href*="/teams/"]').first()).toBeVisible();

  await field.click();
  await expect(page.getByRole("searchbox", { name: "Clubs" })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/[?&]club=\d+/);

  await page.getByRole("button", { name: "Clear selection" }).click();
  await expect(page).not.toHaveURL(/[?&]club=/);
  await expect(page.getByRole("button", { name: "Clubs All clubs" })).toBeVisible();
});
