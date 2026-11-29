// src/frontend/features/players/api/playersQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants";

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
   * Query options for fetching match history for a specific player.
   *
   * @example
   * useQuery(playersQueries.matches(123))
   *
   * @param id - the player whose matches to fetch
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  matches: (id: number) => ({
    queryKey: playersKeys.matches(id),
    queryFn: ({ signal }: QueryFunctionContext) =>
      playersService.getMatches(id, signal),
    ...CACHE_TIERS.matchHistory,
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
