// apps/frontend/features/organizations/committees/api/useCommittees.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";

import type { Committee } from "../types/Committee";
import type { CommitteeFilters } from "../types/CommitteeFilters";
import { committeesQueries } from "./committeesQueries";

/**
 * Hook to fetch all committees with optional filters.
 *
 * @param filters - Optional filter criteria
 * @param options - `initialData` seeds the cache from a server render
 * @returns React Query result with committees data
 *
 * @example
 * const { data: committees, isLoading } = useCommittees({ leagueId: 1 });
 */
export function useCommittees(
  filters?: CommitteeFilters,
  options?: { initialData?: Committee[] },
) {
  return useQuery<Committee[], ApiError>({
    ...committeesQueries.list(filters),
    initialData: options?.initialData,
  });
}
