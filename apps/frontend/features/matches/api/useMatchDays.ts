// apps/frontend/features/matches/api/useMatchDays.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";

import type { MatchDays } from "../types/MatchDays";
import { matchesQueries } from "./matchesQueries";

/**
 * The nearest match days before and after a date.
 *
 * @param date - the day to look around
 * @returns TanStack's query result
 */
export function useMatchDays(date: string) {
  return useQuery<MatchDays, ApiError>(matchesQueries.days(date));
}
