// apps/frontend/app/robots.spec.ts
import type { MetadataRoute } from "next";
import { afterEach, describe, expect, it, vi } from "vitest";

// SITE_URL is read from FRONTEND_URL when its module loads, so each test
// sets the variable and then loads robots.ts afresh.
async function robotsWith(frontendUrl: string | undefined) {
  vi.resetModules();
  vi.stubEnv("FRONTEND_URL", frontendUrl);
  const { default: robots } = await import("./robots");
  return robots();
}

// What a crawler honouring robots.txt does: obey the group naming it, or
// the `*` group when none does, and stay off `/` if that group disallows it.
function mayCrawl(rules: MetadataRoute.Robots["rules"], agent: string) {
  const groups = Array.isArray(rules) ? rules : [rules];
  const names = (group: (typeof groups)[number]) =>
    ([] as string[]).concat(group.userAgent ?? []);
  const group =
    groups.find((g) => names(g).includes(agent)) ??
    groups.find((g) => names(g).includes("*"));
  const disallowed = ([] as string[]).concat(group?.disallow ?? []);
  return !disallowed.includes("/");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("robots", () => {
  it.each([
    "GPTBot",
    "Amazonbot",
    "Meta-ExternalAgent",
    "Bytespider",
    "ClaudeBot",
    "CCBot",
    "Reflectionbot",
    "ElevenlabsCrawler",
    "DataForSeoBot",
    "SemrushBot",
  ])("keeps %s off the whole site", async (agent) => {
    const { rules } = await robotsWith("https://example.org");
    expect(mayCrawl(rules, agent)).toBe(false);
  });

  it.each([
    "Googlebot",
    "Bingbot",
    "Applebot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "PerplexityBot",
    "Claude-SearchBot",
  ])("lets %s, which brings visitors, crawl the site", async (agent) => {
    const { rules } = await robotsWith("https://example.org");
    expect(mayCrawl(rules, agent)).toBe(true);
  });

  it("points to the sitemap at the site's origin", async () => {
    const { sitemap } = await robotsWith("https://example.org");
    expect(sitemap).toBe("https://example.org/sitemap.xml");
  });

  it("writes no sitemap line when the build has no FRONTEND_URL", async () => {
    const result = await robotsWith(undefined);
    expect(result).not.toHaveProperty("sitemap");
  });
});
