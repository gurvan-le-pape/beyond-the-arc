// apps/frontend/features/organizations/clubs/api/clubsQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cacheTiers";

/**
 * How often the map asks which clubs are playing. The set changes only at
 * tip-off and the final whistle, a few times a weekend day, so the score's
 * 5 seconds would be wasted here.
 */
const LIVE_CLUBS_POLL_MS = 30_000;

import type { ClubFilters } from "../types/ClubFilters";
import { clubsService } from "./clubs.service";
import { clubsKeys } from "./clubsKeys";

/**
 * Query options for every clubs request: key, fetcher and cache policy in one
 * object, spread by the hooks in `useClubs.ts`, so call sites cannot disagree
 * on any of the three. The pattern is described in `docs/frontend.md`.
 */
export const clubsQueries = {
  /**
   * Query options for fetching clubs with optional filters and pagination.
   *
   * @example
   * useQuery(clubsQueries.list({ committeeId: 123 }))
   *
   * @param filters - filter and pagination criteria; part of the cache key, so each combination caches separately
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: (filters?: ClubFilters) => ({
    queryKey: clubsKeys.list(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      clubsService.getAll(filters, signal),
    ...CACHE_TIERS.entity,
  }),

  /**
   * Query options for fetching all clubs without filtering (`GET /clubs/all`).
   * On `/map`, `useMapData` seeds it with `initialData` from the server fetch,
   * so this `queryFn` does not run there.
   *
   * @example
   * useQuery(clubsQueries.allClubs())
   *
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  allClubs: () => ({
    queryKey: clubsKeys.allClubs(),
    queryFn: ({ signal }: QueryFunctionContext) =>
      clubsService.getAllClubs(signal),
    ...CACHE_TIERS.clubList,
  }),

  /**
   * Query options for one club, its teams included.
   *
   * @example
   * useQuery(clubsQueries.detail(42))
   *
   * @param id - the club's id
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  /**
   * Query options for the clubs playing now, asked for again every 30 s for
   * as long as a component uses them.
   *
   * @returns query options to spread into `useQuery`
   */
  live: () => ({
    queryKey: clubsKeys.live(),
    queryFn: ({ signal }: QueryFunctionContext) => clubsService.getLive(signal),
    refetchInterval: LIVE_CLUBS_POLL_MS,
    ...CACHE_TIERS.matches,
  }),

  detail: (id: number) => ({
    queryKey: clubsKeys.detail(id),
    queryFn: ({ signal }: QueryFunctionContext) =>
      clubsService.getById(id, signal),
    ...CACHE_TIERS.entity,
  }),

  /**
   * Query options for the club name-search combo box.
   *
   * No `enabled` here, deliberately. Whether a search should run is a decision
   * about the *call site* — `usePlayerSearch` gates its equivalent on a
   * non-empty term, while `ClubComboBoxFilter` wants the first twenty clubs listed
   * before the user types anything, because it is a filter dropdown rather than
   * an autocomplete. A shared options factory is the wrong place to settle
   * that: it is spread into every consumer, and a consumer reading its own
   * `useQuery` call cannot see the flag that decides whether it fetches.
   *
   * @example
   * useQuery(clubsQueries.search("monaco", { leagueId: 3 }))
   *
   * @param search - the term to match club names against
   * @param filters - optional committee or league scope
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  search: (
    search: string,
    filters?: Pick<ClubFilters, "committeeId" | "leagueId">,
  ) => ({
    queryKey: clubsKeys.search(search, filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      clubsService.getAll({ search, ...filters, limit: 20, page: 1 }, signal),
    ...CACHE_TIERS.nameSearch,
  }),
} as const;
