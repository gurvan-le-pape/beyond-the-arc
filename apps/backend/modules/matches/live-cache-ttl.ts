// apps/backend/modules/matches/live-cache-ttl.ts
import { CACHE_TTL, MatchStatus } from "@common/constants";

/**
 * How long to cache a response of matches: 5 seconds when it holds a live
 * match, whose score moves with every tick of the engine, and a minute
 * otherwise. A list of matches is a page (`items`) or a plain array.
 *
 * @param response - the route's return value: a page of matches, or an array
 * @returns the TTL in milliseconds, for `CacheInterceptor`
 */
export function matchesCacheTtl(response: unknown): number {
  const matches = Array.isArray(response)
    ? response
    : (response as { items?: unknown } | null)?.items;
  const holdsLive =
    Array.isArray(matches) &&
    matches.some(
      (match) => (match as { status?: unknown }).status === MatchStatus.LIVE,
    );
  return holdsLive ? CACHE_TTL.LIVE_DATA : CACHE_TTL.DYNAMIC_DATA;
}
