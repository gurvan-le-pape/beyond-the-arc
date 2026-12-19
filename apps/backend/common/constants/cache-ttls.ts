// apps/backend/common/constants/cache-ttls.ts
/**
 * Centralized cache TTL (Time To Live) constants.
 *
 * All values are in **milliseconds**. cache-manager 7 is built on Keyv, whose
 * `ttl` is milliseconds; the seconds convention belongs to cache-manager 4.
 * Measured on the locked 7.2.8: an entry written with `ttl: 300` is already
 * gone 400 ms later, not in five minutes.
 *
 * Keep the unit in the name of anything derived from these (`ttlMs`), and do
 * not reintroduce a bare number at a call site. Which endpoint uses which tier
 * is the table in `docs/api.md` (Caching).
 */
export const CACHE_TTL = {
  /** 10 minutes: data that changes only with a data refresh. */
  STATIC_DATA: 600_000,

  /** 5 minutes. */
  MODERATE_DATA: 300_000,

  /** 1 minute: data that moves with every simulated round. */
  DYNAMIC_DATA: 60_000,

  /**
   * 5 seconds, the live engine's tick: a response holding a match being
   * played, whose score moves with every tick.
   */
  LIVE_DATA: 5_000,
} as const;

/**
 * The `Cache-Control` of a live match (`GET /matches/:id`): shared caches,
 * Cloudflare's edge among them, keep it 5 seconds, the engine's tick. Viewers of
 * one match then cost the API one request per 5 seconds. Any other match is
 * sent with no `Cache-Control`, which the edge's rule for the route bypasses
 * (`infra/terraform/cloudflare/cache.tf`).
 */
export const LIVE_MATCH_CACHE_CONTROL = "public, s-maxage=5";
