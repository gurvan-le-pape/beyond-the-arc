// apps/frontend/features/matches/api/matchesKeys.ts
import type { MatchDayFilters } from "../types/MatchDayFilters";
import type { MatchFilters } from "../types/MatchFilters";

export const matchesKeys = {
  all: ["matches"] as const,
  lists: () => [...matchesKeys.all, "list"] as const,
  list: (filters?: MatchFilters) => [...matchesKeys.lists(), filters] as const,
  detail: (id: number) => [...matchesKeys.all, "detail", id] as const,
  day: (filters: MatchDayFilters) =>
    [...matchesKeys.all, "day", filters] as const,
  days: (date: string) => [...matchesKeys.all, "days", date] as const,
};
