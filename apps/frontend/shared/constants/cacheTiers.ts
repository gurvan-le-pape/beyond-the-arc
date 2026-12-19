// apps/frontend/shared/constants/cacheTiers.ts

const MINUTE = 60 * 1000;

/**
 * The client cache lifetimes, one entry per row of the cache table in
 * docs/frontend.md ("Cache timing policy"), which gives each one's reason.
 * A query spreads one tier; a new query picks an existing tier rather than a
 * fresh number.
 */
export const CACHE_TIERS = {
  live: { staleTime: 0, gcTime: MINUTE },
  nameSearch: { staleTime: MINUTE, gcTime: 2 * MINUTE },
  matches: { staleTime: 2 * MINUTE, gcTime: 5 * MINUTE },
  playerStats: { staleTime: 2 * MINUTE, gcTime: 10 * MINUTE },
  entity: { staleTime: 5 * MINUTE, gcTime: 10 * MINUTE },
  leagues: { staleTime: 5 * MINUTE, gcTime: 15 * MINUTE },
  clubList: { staleTime: 24 * 60 * MINUTE, gcTime: 10 * MINUTE },
  geometry: { staleTime: Infinity, gcTime: Infinity },
} as const;
