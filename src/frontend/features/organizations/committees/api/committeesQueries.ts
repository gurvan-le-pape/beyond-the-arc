// src/frontend/features/organizations/committees/api/committeesQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cache-tiers";

import type { CommitteeFilters } from "../types/CommitteeFilters";
import { committeesService } from "./committees.service";
import { committeesKeys } from "./committeesKeys";

/**
 * Query options for every committees request: key, fetcher and cache policy in
 * one object, spread by the hooks in `useCommittees.ts`, so call sites cannot
 * disagree on any of the three. The pattern is described in
 * `docs/frontend.md`.
 */
export const committeesQueries = {
  /**
   * Query options for fetching all committees with optional filters.
   *
   * @example
   * useQuery(committeesQueries.list({ leagueId: 1 }))
   *
   * @param filters - filter criteria; part of the cache key
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: (filters?: CommitteeFilters) => ({
    queryKey: committeesKeys.list(filters),
    queryFn: ({ signal }: QueryFunctionContext) =>
      committeesService.getAll(filters, signal),
    ...CACHE_TIERS.entity,
  }),
} as const;
