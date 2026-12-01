// src/frontend/features/matches/api/useMatches.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { Match } from "../types/Match";
import type { MatchFilters } from "../types/MatchFilters";
import { matchesQueries } from "./matchesQueries";

/**
 * Hook to fetch all matches with optional filters and pagination.
 *
 * @param filters - Optional filter criteria
 * @param options - Additional query options
 * @returns React Query result with paginated matches
 *
 * @example
 * const { data, isLoading } = useMatches({
 *   poolId: 1,
 *   page: 1,
 *   limit: 20,
 * });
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
