import { expect, test } from "../fixtures";

/** Written again rather than read from the message files: a lost or swapped sentence fails. */
const words = {
  en: {
    title: "The site is being rebuilt",
    text: "A new version of Beyond The Arc is on its way. Until it opens, the current site stays at beyondthearc.app.",
  },
  fr: {
    title: "Le site est en reconstruction",
    text: "Une nouvelle version de Beyond The Arc arrive. En attendant son ouverture, le site actuel reste sur beyondthearc.app.",
  },
};

for (const [address, other] of [
  ["en", "fr"],
  ["fr", "en"],
] as const) {
  test(`/${address} says the site is being rebuilt, in its own language first`, async ({ page }) => {
    const response = await page.goto(`/${address}`);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Beyond The Arc");
    // What a screen reader and a translator read the page as.
    await expect(page.locator("html")).toHaveAttribute("lang", address);

    // The stylesheet is there: without it the words alone would still pass.
    await expect(page.getByRole("main")).toHaveCSS("max-width", "576px");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Beyond The Arc");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      words[address].title,
      words[other].title,
    ]);
    for (const language of [address, other]) {
      const part = page.locator(`section[lang=${language}]`);
      await expect(part.getByRole("paragraph")).toHaveText(words[language].text);
      await expect(part.getByRole("link")).toHaveAttribute("href", "https://beyondthearc.app");
    }
  });
}

test("the bare address leads to the English page", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL("/en");
  // Not a permanent one, which browsers would remember.
  const redirect = await response!.request().redirectedFrom()?.response();
  expect(redirect?.status()).toBe(307);
});
