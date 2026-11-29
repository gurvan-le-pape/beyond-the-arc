// src/backend/common/constants/cache-max-entries.ts

/**
 * Hard ceiling on how many entries the in-memory response cache may hold.
 * Every route is public and the cache is keyed by URL, so without a ceiling
 * the caller chooses how many entries exist.
 *
 * Sized against the largest body a caller can multiply: a 100-row page,
 * about 50 KB, so 500 entries is about 25 MB. A route whose responses are
 * both large and keyed by an unbounded id (`/teams/:teamId/shots`) stays
 * uncached rather than raise that figure (see `team-shots.controller.ts`).
 * Redo the arithmetic before raising it.
 */
export const CACHE_MAX_ENTRIES = 500;
