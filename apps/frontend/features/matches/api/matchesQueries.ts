// apps/frontend/features/matches/api/matchesQueries.ts
import type { Query, QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cacheTiers";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { ChampionshipMatches } from "../types/ChampionshipMatches";
import type { MatchDayFilters } from "../types/MatchDayFilters";
import type { MatchDetail } from "../types/MatchDetail";
import type { MatchFilters } from "../types/MatchFilters";
import { matchesService } from "./matches.service";
import { matchesKeys } from "./matchesKeys";

/**
 * How often a match being played is asked for again. The engine writes a
 * match's events every few seconds, and the edge caches a live match for the
 * same 5 s (`LIVE_MATCH_CACHE_CONTROL` in the backend), so asking sooner would
 * only get the edge's copy again.
 */
const LIVE_POLL_MS = 5000;

/**
 * Query options for every matches request: key, fetcher and cache policy in
 * one object, spread by the hooks in `useMatches.ts` and `useMatch.ts`, so call sites cannot
 * disagree on any of the three. The pattern is
 * described in `docs/frontend.md`.
 */
export const matchesQueries = {
  /**
   * Query options for fetching all matches with filters and pagination.
   *
   * @example
   * useQuery(matchesQueries.list({ poolId: 1 }))
   *
   * @param filters - filter and pagination criteria; part of the cache key, so each combination caches separately
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: (filters?: MatchFilters) => ({
    queryKey: matchesKeys.list(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      matchesService.getAll(filters, signal),
    ...CACHE_TIERS.matches,
  }),

  /**
   * Query options for one match, asked for again every 5 s while it is being
   * played and never once it is not.
   *
   * @param id - the match's id
   * @returns query options to spread into `useQuery` — key, fetcher, polling and cache policy together
   */
  /**
   * Query options for one competition day's matches by championship, asked
   * for again every 5 s while the page holds a live match, whose score moves
   * with every tick, and never once it holds none.
   *
   * @param filters - the day, the competition filters and the page; part of the cache key
   * @returns query options to spread into `useQuery` — key, fetcher, polling and cache policy together
   */
  day: (filters: MatchDayFilters) => ({
    queryKey: matchesKeys.day(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      matchesService.getDay(filters, signal),
    refetchInterval: (
      query: Query<PaginatedResponse<ChampionshipMatches>, ApiError>,
    ) =>
      query.state.data?.items.some((group) =>
        group.matches.some((match) => match.status === MatchStatus.LIVE),
      )
        ? LIVE_POLL_MS
        : false,
    ...CACHE_TIERS.matches,
  }),

  /**
   * Query options for the match days around a date.
   *
   * @param date - the day to look around
   * @returns query options to spread into `useQuery`
   */
  days: (date: string) => ({
    queryKey: matchesKeys.days(date),
    queryFn: ({ signal }: QueryFunctionContext) =>
      matchesService.getDays(date, signal),
    ...CACHE_TIERS.matches,
  }),

  detail: (id: number) => ({
    queryKey: matchesKeys.detail(id),
    queryFn: ({ signal }: QueryFunctionContext) =>
      matchesService.getById(id, signal),
    refetchInterval: (query: Query<MatchDetail, ApiError>) =>
      query.state.data?.status === MatchStatus.LIVE ? LIVE_POLL_MS : false,
    ...CACHE_TIERS.live,
  }),
} as const;
