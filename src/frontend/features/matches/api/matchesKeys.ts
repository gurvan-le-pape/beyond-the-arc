// src/frontend/features/matches/api/matchesKeys.ts
import type { MatchFilters } from "../types/MatchFilters";

export const matchesKeys = {
  all: ["matches"] as const,
  lists: () => [...matchesKeys.all, "list"] as const,
  list: (filters?: MatchFilters) => [...matchesKeys.lists(), filters] as const,
  events: (id: number) => [...matchesKeys.all, "detail", id, "events"] as const,
};
