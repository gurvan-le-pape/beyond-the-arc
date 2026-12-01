// src/frontend/features/players/api/playersQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cache-tiers";

import type { PlayerFilters } from "../types/PlayerFilters";
import type { PlayerSearchFilters } from "../types/PlayerSearchFilters";
import { playersService } from "./players.service";
import { playersKeys } from "./playersKeys";

/**
 * Query options for every players request: key, fetcher and cache policy in
 * one object, spread by the hooks in `usePlayers.ts`, so call sites cannot
 * disagree on any of the three. The pattern is described in
 * `docs/frontend.md`.
 */
export const playersQueries = {
  /**
   * Query options for fetching players with optional filters and pagination.
   *
   * @example
   * useQuery(playersQueries.list({ leagueId: 1, page: 1 }))
   *
   * @param filters - filter and pagination criteria; part of the cache key, so each combination caches separately
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: (filters?: PlayerFilters) => ({
    queryKey: playersKeys.list(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      playersService.getAll(filters, signal),
    ...CACHE_TIERS.entity,
  }),

  /**
   * Query options for fetching one player with their season stats.
   *
   * @example
   * useQuery(playersQueries.detail(123))
   *
   * @param id - the player to fetch
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  detail: (id: number) => ({
    queryKey: playersKeys.detail(id),
    queryFn: ({ signal }: QueryFunctionContext) =>
      playersService.getById(id, signal),
    ...CACHE_TIERS.playerStats,
  }),

  /**
   * Query options for the name-search autocomplete.
   *
   * @example
   * useQuery(playersQueries.search("dupont", { gender: Gender.M }))
   *
   * @param search - the search term, already debounced by the caller
   * @param filters - narrows the search to comparable players
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  search: (search: string, filters?: PlayerSearchFilters) => ({
    queryKey: playersKeys.search(search, filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      playersService.search(search, filters, signal),
    ...CACHE_TIERS.nameSearch,
  }),
} as const;
