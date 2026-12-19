// apps/frontend/features/matches/api/useMatchDay.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { ChampionshipMatches } from "../types/ChampionshipMatches";
import type { MatchDayFilters } from "../types/MatchDayFilters";
import { matchesQueries } from "./matchesQueries";

/**
 * One competition day's matches by championship, following the live ones.
 *
 * @param filters - the day, the competition filters and the page
 * @param options - `enabled: false` waits, such as until the day is known
 * @returns TanStack's query result
 */
export function useMatchDay(
  filters: MatchDayFilters,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedResponse<ChampionshipMatches>, ApiError>({
    ...matchesQueries.day(filters),
    enabled: options?.enabled ?? true,
  });
}
