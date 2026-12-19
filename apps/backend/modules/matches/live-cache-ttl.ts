// apps/backend/modules/matches/live-cache-ttl.ts
import { CACHE_TTL, MatchStatus } from "@common/constants";

/**
 * Whether an entry of a list is a live match, or a group (a championship's
 * `matches`) holding one.
 */
const isOrHoldsLive = (entry: unknown): boolean => {
  const { status, matches } = (entry ?? {}) as {
    status?: unknown;
    matches?: unknown;
  };
  return (
    status === MatchStatus.LIVE ||
    (Array.isArray(matches) && matches.some(isOrHoldsLive))
  );
};

/**
 * How long to cache a response of matches: 5 seconds when it holds a live
 * match, whose score moves with every tick of the engine, and a minute
 * otherwise. A list is a page (`items`) or a plain array, of matches or of
 * groups of matches.
 *
 * @param response - the route's return value: a page or an array
 * @returns the TTL in milliseconds, for `CacheInterceptor`
 */
export function matchesCacheTtl(response: unknown): number {
  const entries = Array.isArray(response)
    ? response
    : (response as { items?: unknown } | null)?.items;
  const holdsLive = Array.isArray(entries) && entries.some(isOrHoldsLive);
  return holdsLive ? CACHE_TTL.LIVE_DATA : CACHE_TTL.DYNAMIC_DATA;
}
