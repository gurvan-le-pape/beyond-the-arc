import { expect, test } from "../fixtures";

// The seeded data is random: the journeys follow links and check that each
// page shows real data, never a given name or score.

test("home → standings → team → player", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Full table" }).click();
  await expect(page).toHaveURL(/\/en\/championships\/\d+/);
  const teamLinks = page.getByRole("main").locator('a[href*="/teams/"]');
  await expect(teamLinks.nth(1)).toBeVisible();

  await teamLinks.first().click();
  await expect(page).toHaveURL(/\/en\/teams\/\d+/);
  await expect(page.getByRole("heading", { name: "Roster" })).toBeVisible();

  const playerLinks = page.getByRole("main").locator('a[href*="/players/"]');
  await expect(playerLinks).toHaveCount(12);
  await playerLinks.first().click();
  await expect(page).toHaveURL(/\/en\/players\/\d+/);
  await expect(
    page.getByRole("heading", { name: "Season statistics" }),
  ).toBeVisible();
  await expect(
    page.getByRole("main").locator('a[href*="/matches/"]').first(),
  ).toBeVisible();
});

test("player: compares with a team-mate found by name", async ({ page }) => {
  await page.goto("/en");
  await page.getByRole("link", { name: "Full table" }).click();
  await page.getByRole("main").locator('a[href*="/teams/"]').first().click();
  await expect(page).toHaveURL(/\/en\/teams\/\d+/);

  // A team-mate shares the player's gender and category, so the search offers
  // them; by full name, since a surname alone can fill the 20 results. A
  // roster's shirt-number link is named after its player.
  const playerLinks = page.getByRole("main").locator('a[href*="/players/"]');
  await expect(playerLinks).toHaveCount(12);
  const mate = await playerLinks.nth(1).getAttribute("aria-label");
  expect(mate).toMatch(/\p{L} \p{L}/u);

  await playerLinks.first().click();
  await expect(page).toHaveURL(/\/en\/players\/\d+/);
  await page.getByRole("button", { name: /Player to compare/ }).click();
  await page.keyboard.type(mate!);
  await page
    .getByRole("option", { name: new RegExp(mate!) })
    .first()
    .click();

  await expect(
    page.getByRole("button", {
      name: new RegExp(`Player to compare.*${mate}`),
    }),
  ).toBeVisible();
});

test("match: box scores and play-by-play", async ({ page }) => {
  await page.goto("/en");
  // A forfeit has no box scores and no play-by-play, and the seed makes some.
  // A live match has no box scores until its whistle.
  await page
    .getByRole("main")
    .locator('a[href*="/matches/"]')
    .filter({ hasNotText: "Forfeit" })
    .filter({ hasNot: page.getByText("Live", { exact: true }) })
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/matches\/\d+/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(" vs ");

  for (const tab of ["Home Team", "Away Team"]) {
    await page.getByRole("tab", { name: tab }).click();
    const panel = page.getByRole("tabpanel");
    await expect(panel.locator('a[href*="/players/"]').first()).toBeVisible();
  }

  await page.getByRole("tab", { name: "Play-by-play" }).click();
  await expect(page.getByRole("tabpanel")).not.toBeEmpty();
});

test("match: the play-by-play ends on the official score", async ({ page }) => {
  await page.goto("/en");
  await page
    .getByRole("main")
    .locator('a[href*="/matches/"]')
    .filter({ hasNotText: "Forfeit" })
    .filter({ hasNot: page.getByText("Live", { exact: true }) })
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/matches\/\d+/);

  // The header's score: home, a dash of its own, away.
  const hero = page
    .getByRole("main")
    .locator(":has(> span:text-is('–'))")
    .first();
  const official = ((await hero.innerText()).match(/\d+/g) ?? []).join("–");
  expect(official).toMatch(/^\d+–\d+$/);

  // The running score after each basket, summed from the plays the API sends;
  // oldest first by default, so the last one is the score at the buzzer.
  await page.getByRole("tab", { name: "Play-by-play" }).click();
  const runningScores = page.getByRole("tabpanel").getByText(/^\d+–\d+$/);
  await expect(runningScores.last()).toHaveText(official);
});

test("championships picker → a regional championship", async ({ page }) => {
  await page.goto("/en/championships");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Corse", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/league=5/);
  await expect(page.getByRole("heading", { name: "Corse" })).toBeVisible();

  await page
    .getByRole("main")
    .locator('a[href*="/championships/"]')
    .first()
    .click();
  await expect(page).toHaveURL(/\/en\/championships\/\d+/);
  await expect(page.getByRole("heading", { name: "Standings" })).toBeVisible();
  await expect(
    page.getByRole("main").locator('a[href*="/teams/"]').nth(1),
  ).toBeVisible();
});

test("championships picker drops its map on a phone and keeps the list", async ({
  page,
  isMobile,
}) => {
  await page.goto("/en/championships");
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Corse", exact: true })
      .first(),
  ).toBeVisible();
  const map = page.getByText(
    "Click a region to see its league's championships.",
  );
  await (isMobile ? expect(map).toBeHidden() : expect(map).toBeVisible());
});

test("live: the day's matches → a championship", async ({ page }) => {
  await page.goto("/en/live");
  const championships = page.getByRole("main").getByRole("region");
  const noMatches = page.getByText("No matches on this day");
  await expect(championships.first().or(noMatches)).toBeVisible();

  // A day without matches is one step from the last results.
  if (await noMatches.isVisible()) {
    await page.getByRole("button", { name: /^Previous match day/ }).click();
    await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}/);
  }

  await expect(
    championships.first().locator('a[href*="/matches/"]').first(),
  ).toBeVisible();
  await championships.first().locator('a[href*="/championships/"]').click();
  await expect(page).toHaveURL(/\/en\/championships\/\d+/);
});
