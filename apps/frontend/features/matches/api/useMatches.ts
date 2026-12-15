// apps/frontend/features/matches/api/useMatches.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { Match } from "../types/Match";
import type { MatchFilters } from "../types/MatchFilters";
import { matchesQueries } from "./matchesQueries";

/**
 * One page of matches for the given filters, cached per filter set.
 *
 * @param filters - the filters and page; none lists every match
 * @param options - `enabled: false` holds the request until the caller is ready
 * @returns the query, its data one page of matches
 */
export function useMatches(
  filters?: MatchFilters,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedResponse<Match>, ApiError>({
    ...matchesQueries.list(filters),
    enabled: options?.enabled ?? true,
  });
}
