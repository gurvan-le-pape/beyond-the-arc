// apps/frontend/features/matches/types/MatchDayFilters.ts
import type { MatchFilters } from "./MatchFilters";

/**
 * What `/matches/by-championship` takes: a competition day, the matches list's
 * competition filters, and the page, which counts championships.
 */
export type MatchDayFilters = Pick<
  MatchFilters,
  | "category"
  | "gender"
  | "level"
  | "committeeId"
  | "leagueId"
  | "page"
  | "limit"
> & { date: string };
