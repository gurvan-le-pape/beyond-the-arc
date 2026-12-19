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
/**
 * A table as it stands moves with every basket while one of its teams is
 * playing, and only at the whistle otherwise: a pool's rows, or a club's
 * teams' ranks.
 *
 * @param rows - the response, rows each saying whether their team is playing
 * @returns the cache lifetime in milliseconds
 */
export const liveStandingsCacheTtl = (rows: unknown): number =>
  Array.isArray(rows) &&
  rows.some((row) => (row as { isPlaying?: unknown }).isPlaying === true)
    ? CACHE_TTL.LIVE_DATA
    : CACHE_TTL.DYNAMIC_DATA;

export function matchesCacheTtl(response: unknown): number {
  const entries = Array.isArray(response)
    ? response
    : (response as { items?: unknown } | null)?.items;
  const holdsLive = Array.isArray(entries) && entries.some(isOrHoldsLive);
  return holdsLive ? CACHE_TTL.LIVE_DATA : CACHE_TTL.DYNAMIC_DATA;
}
