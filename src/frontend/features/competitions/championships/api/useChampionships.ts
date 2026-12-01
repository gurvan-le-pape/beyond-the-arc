// src/frontend/features/competitions/championships/api/useChampionships.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { Championship } from "../types/Championship";
import type { ChampionshipFilters } from "../types/ChampionshipFilters";
import { championshipsQueries } from "./championshipsQueries";

/**
 * Hook to fetch all championships with optional filters.
 *
 * @param filters - Optional filter criteria
 * @param options - Additional query options
 * @returns React Query result with championships data
 *
 * @example
 * const { data: championships, isLoading } = useChampionships({ level: 'national' });
 */
export function useChampionships(
  filters?: ChampionshipFilters,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedResponse<Championship>, ApiError>({
    ...championshipsQueries.list(filters),
    enabled: options?.enabled ?? true,
  });
}
