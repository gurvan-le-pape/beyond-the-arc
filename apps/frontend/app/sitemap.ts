// apps/frontend/app/sitemap.ts
import type { MetadataRoute } from "next";

import { clubsService } from "@/features/organizations/clubs/api/clubs.service";
import { committeesService } from "@/features/organizations/committees/api/committees.service";
import { leaguesService } from "@/features/organizations/leagues/api/leagues.service";
import { SITE_URL } from "@/shared/constants/siteUrl";

import { LOCALES } from "../locales";

/**
 * Generated per request, never at build.
 *
 * Prerendering this route means enumerating every club while the image is
 * being built — where the only reachable API is the public production origin,
 * over the internet, with no backend on the build network. A build that runs
 * while production is slow or down then bakes an empty sitemap into the image
 * and serves it until the next revalidation.
 *
 * Per-request generation is not the expensive half it looks like: the three
 * services below read through Next's Data Cache at `ServerRevalidate.REFERENCE`,
 * so this costs one backend call per endpoint per day however often the
 * sitemap is fetched — and it is correct the moment a deploy finishes.
 */
export const dynamic = "force-dynamic";

type ChangeFrequency = MetadataRoute.Sitemap[number]["changeFrequency"];

/** The routes that exist once, as [path, change frequency, priority]. */
const STATIC_ROUTES: [string, ChangeFrequency, number][] = [
  ["", "daily", 1],
  ["/about", "monthly", 0.5],
  ["/product", "monthly", 0.5],
  ["/architecture", "monthly", 0.5],
  ["/docs", "weekly", 0.6],
  ["/live", "daily", 0.7],
  ["/map", "weekly", 0.7],
  ["/search", "weekly", 0.7],
  ["/championships", "daily", 0.8],
  ["/organizations", "weekly", 0.8],
  ["/organizations/clubs", "weekly", 0.8],
  ["/organizations/leagues", "weekly", 0.8],
  ["/organizations/committees", "weekly", 0.7],
];

function localizedUrls(
  origin: string,
  path: string,
  changeFrequency: ChangeFrequency,
  priority: number,
): MetadataRoute.Sitemap {
  return LOCALES.map((locale) => ({
    url: `${origin}/${locale}${path}`,
    changeFrequency,
    priority,
    alternates: {
      languages: Object.fromEntries(
        LOCALES.map((l) => [l, `${origin}/${l}${path}`]),
      ),
    },
  }));
}

/**
 * The sitemap Next generates: the static routes and the club, league and
 * committee pages, in every locale.
 *
 * **Championship, team, player and match pages are omitted** deliberately:
 * players and matches alone number in the hundreds of thousands, and all four
 * are generated on first request rather than pre-built. Organisations number
 * a few thousand and change once a season, so they are listed.
 *
 * Each entry carries `alternates.languages` for both locales, so a crawler
 * treats the two as translations of one page rather than as duplicates.
 *
 * @returns the sitemap entries Next serialises to `/sitemap.xml`
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!SITE_URL) {
    throw new Error("FRONTEND_URL is not set, so the sitemap has no origin.");
  }
  const origin = SITE_URL;

  // Each list degrades to [] on its own: one unavailable endpoint costs its own
  // entity's URLs, never the whole sitemap.
  const [clubs, leagues, committees] = await Promise.all([
    clubsService.getAllClubs().catch(() => []),
    leaguesService.getAll().catch(() => []),
    committeesService.getAll().catch(() => []),
  ]);

  return [
    ...STATIC_ROUTES.flatMap(([path, frequency, priority]) =>
      localizedUrls(origin, path, frequency, priority),
    ),
    ...clubs.flatMap((club) =>
      localizedUrls(origin, `/organizations/clubs/${club.id}`, "weekly", 0.6),
    ),
    ...leagues.flatMap((league) =>
      localizedUrls(
        origin,
        `/organizations/leagues/${league.id}`,
        "weekly",
        0.6,
      ),
    ),
    ...committees.flatMap((committee) =>
      localizedUrls(
        origin,
        `/organizations/committees/${committee.id}`,
        "monthly",
        0.5,
      ),
    ),
  ];
}
