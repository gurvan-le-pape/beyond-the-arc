// apps/frontend/features/organizations/clubs/api/clubsKeys.ts
import type { ClubFilters } from "../types/ClubFilters";

export const clubsKeys = {
  all: ["clubs"] as const,
  lists: () => [...clubsKeys.all, "list"] as const,
  list: (filters?: ClubFilters) => [...clubsKeys.lists(), filters] as const,
  allClubs: () => [...clubsKeys.all, "all"] as const,
  live: () => [...clubsKeys.all, "live"] as const,
  detail: (id: number) => [...clubsKeys.all, "detail", id] as const,
  /**
   * The key of a club name search. No filters and filters left undefined are
   * the same request, so they get the same key: the quick search, which
   * passes none, and the club filter, which passes both, share one cache entry.
   *
   * @param search - the term to match club names against
   * @param filters - optional committee or league scope
   * @returns the query key
   */
  search: (
    search: string,
    filters?: Pick<ClubFilters, "committeeId" | "leagueId">,
  ) => [...clubsKeys.all, "search", search, filters ?? {}] as const,
};
