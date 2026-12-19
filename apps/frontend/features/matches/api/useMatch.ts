// apps/frontend/features/matches/api/useMatch.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";

import type { MatchDetail } from "../types/MatchDetail";
import { matchesQueries } from "./matchesQueries";

/**
 * One match, starting from the copy the server rendered and asked for again
 * every 5 s while it is being played. Every caller on a page shares the one
 * query, so the header and the play-by-play make one request between them.
 *
 * @param initialMatch - the match as the server rendered it; it may be up to the page's revalidation period old, so it is refetched at once
 * @returns the query, its data the latest copy of the match
 */
export function useMatch(initialMatch: MatchDetail) {
  return useQuery<MatchDetail, ApiError>({
    ...matchesQueries.detail(initialMatch.id),
    initialData: initialMatch,
  });
}
