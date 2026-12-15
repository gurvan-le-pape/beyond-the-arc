// apps/frontend/app/sitemap.spec.ts
import { readdirSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LOCALES } from "@/locales";
import { request } from "@/shared/api/request";

import sitemap from "./sitemap";

/**
 * The sitemap against the pages that exist: it is a hand-written table, and a
 * page added or removed beside it would otherwise go unlisted, or be listed
 * as a 404, without anything noticing.
 */

type RequestOptions = Parameters<typeof request>[1];

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

const { ORIGIN } = vi.hoisted(() => ({ ORIGIN: "https://example.test" }));

vi.mock("@/shared/constants/siteUrl", () => ({ SITE_URL: ORIGIN }));

const PAGES_DIR = path.resolve(__dirname, "[locale]");

/** A segment the URL does not show: a route group, `(chrome)`. */
const GROUP = /^\(.*\)$/;

/** What each list endpoint answers, as the API would. */
const LISTS: Record<string, { id: number }[]> = {
  "/clubs/all": [{ id: 7 }],
  "/leagues": [{ id: 3 }],
  "/committees": [{ id: 12 }],
};

/**
 * Every page under `app/[locale]`, as the path a visitor sees: route groups
 * dropped, a dynamic segment kept as `[name]`. The catch-all is the 404 page,
 * not a page of its own.
 */
function pageRoutes(dir = PAGES_DIR, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name === "page.tsx" ? [prefix] : [];
    if (entry.name.startsWith("[...")) return [];
    const segment = GROUP.test(entry.name) ? "" : `/${entry.name}`;
    return pageRoutes(path.join(dir, entry.name), prefix + segment);
  });
}

/** A sitemap URL as the route it lands on: `/en/organizations/clubs/7` → `/organizations/clubs/[clubId]`. */
function routeOf(url: string, routes: string[]): string | undefined {
  const segments = new URL(url).pathname.split("/").slice(2);
  return routes.find((route) => {
    const parts = route.split("/").slice(1);
    return (
      parts.length === segments.length &&
      parts.every((part, i) => part === segments[i] || /^\[\w+\]$/.test(part))
    );
  });
}

function serve(
  answer: (path: string, options?: RequestOptions) => Promise<unknown>,
) {
  vi.mocked(request).mockImplementation(answer as typeof request);
}

const backend = (path: string) =>
  path in LISTS
    ? Promise.resolve(LISTS[path])
    : Promise.reject(new Error(`unexpected request ${path}`));

describe("sitemap", () => {
  beforeEach(() => serve(backend));
  afterEach(() => vi.mocked(request).mockReset());

  it("lists every page that exists without an id, and no page that does not", async () => {
    const routes = pageRoutes();
    const staticRoutes = routes.filter((route) => !route.includes("["));
    const listed = new Set(
      (await sitemap()).map((entry) => routeOf(entry.url, routes)),
    );

    expect(listed).not.toContain(undefined);
    for (const route of staticRoutes) expect(listed).toContain(route);
  });

  it("lists each club, league and committee on the page that shows it", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);

    for (const locale of LOCALES) {
      expect(urls).toContain(`${ORIGIN}/${locale}/organizations/clubs/7`);
      expect(urls).toContain(`${ORIGIN}/${locale}/organizations/leagues/3`);
      expect(urls).toContain(`${ORIGIN}/${locale}/organizations/committees/12`);
    }
  });

  it("lists every page once per locale, each naming all its translations", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(new Set(urls).size).toBe(urls.length);
    for (const entry of entries) {
      const pathname = new URL(entry.url).pathname.replace(/^\/\w+/, "");
      expect(entry.alternates?.languages).toEqual(
        Object.fromEntries(
          LOCALES.map((locale) => [locale, `${ORIGIN}/${locale}${pathname}`]),
        ),
      );
    }
    for (const locale of LOCALES) {
      expect(
        urls.filter((url) => url.startsWith(`${ORIGIN}/${locale}`)),
      ).toHaveLength(urls.length / LOCALES.length);
    }
  });

  it.each([
    ["/clubs/all", "/organizations/clubs/7"],
    ["/leagues", "/organizations/leagues/3"],
    ["/committees", "/organizations/committees/12"],
  ])("loses only its own pages when %s fails", async (failing, lost) => {
    serve((path) =>
      path === failing
        ? Promise.reject(new Error("backend down"))
        : backend(path),
    );
    const urls = (await sitemap()).map((entry) => entry.url);

    const entityPages = [
      "/organizations/clubs/7",
      "/organizations/leagues/3",
      "/organizations/committees/12",
    ];
    const entityUrls = urls.filter((url) =>
      /\/organizations\/\w+\/[^/]+$/.test(url),
    );
    expect(entityUrls.sort()).toEqual(
      LOCALES.flatMap((locale) =>
        entityPages
          .filter((page) => page !== lost)
          .map((page) => `${ORIGIN}/${locale}${page}`),
      ).sort(),
    );
    expect(urls).toContain(`${ORIGIN}/en/organizations`);
  });
});
