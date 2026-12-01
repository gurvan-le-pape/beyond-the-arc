// src/frontend/features/competitions/championships/api/championshipsQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cache-tiers";

import type { ChampionshipFilters } from "../types/ChampionshipFilters";
import { championshipsService } from "./championships.service";
import { championshipsKeys } from "./championshipsKeys";

/**
 * Query options for every championships request: key, fetcher and cache policy
 * in one object, spread by the hooks in `useChampionships.ts`, so call sites
 * cannot disagree on any of the three. The pattern is described in
 * `docs/frontend.md`.
 */
export const championshipsQueries = {
  /**
   * Query options for fetching championships with optional filters.
   *
   * @example
   * useQuery(championshipsQueries.list({ level: 'national' }))
   *
   * @param filters - filter criteria; part of the cache key
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: (filters?: ChampionshipFilters) => ({
    queryKey: championshipsKeys.list(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      championshipsService.getAll(filters, signal),
    ...CACHE_TIERS.entity,
  }),
} as const;
