// apps/frontend/features/organizations/clubs/api/useClubs.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";

import type { ClubBasic } from "../types/ClubBasic";
import type { ClubDetailed } from "../types/ClubDetailed";
import type { ClubFilters } from "../types/ClubFilters";
import type { ClubsPaginatedResponse } from "../types/ClubsPaginatedResponse";
import type { LiveClubs } from "../types/LiveClubs";
import { clubsQueries } from "./clubsQueries";

/**
 * Hook to fetch all clubs with optional filters and pagination.
 *
 * @param filters - Optional filter criteria
 * @returns React Query result with paginated clubs
 *
 * @example
 * const { data: clubs, isLoading } = useClubs({ committeeId: 123 });
 */
export function useClubs(filters?: ClubFilters) {
  return useQuery<ClubsPaginatedResponse, ApiError>(clubsQueries.list(filters));
}

/**
 * Hook to fetch all clubs without filtering, from `/clubs/all`: the clubs map's
 * data, seeded from the server render.
 *
 * @returns React Query result with all clubs
 *
 * @example
 * const { data: clubs = [] } = useAllClubs();
 *
 * @param options - `initialData` seeds the cache from a server render, so the first paint has no loading state
 */
export function useAllClubs(options?: { initialData?: ClubBasic[] }) {
  return useQuery<ClubBasic[], ApiError>({
    ...clubsQueries.allClubs(),
    initialData: options?.initialData,
  });
}

/**
 * Hook to search clubs by name with optional location scoping.
 *
 * Feeds `ClubComboBoxFilter`: fetches a limited set of results on demand as the user types, rather than loading all clubs upfront.
 * Results are scoped to committeeId or leagueId when provided, so the list
 * stays relevant to any active location filter.
 *
 * **Runs on an empty search**, unlike `usePlayerSearch`, which waits for a
 * non-empty term. That is the intended behaviour for the only consumer: a filter
 * combo box should offer options before the user types, so an empty query
 * lists the first twenty clubs. Gate it here, on the hook, if a consumer ever
 * needs autocomplete semantics instead — not in the shared options factory,
 * where the flag would be invisible to every call site.
 *
 * @param search - The search string to filter club names by (case-insensitive)
 * @param filters - Optional committeeId or leagueId to scope results to a location
 * @returns React Query result with paginated clubs matching the search
 *
 * @example
 * const { data, isLoading } = useClubSearch("monaco", { leagueId: 3 });
 *
 * @example
 * // Unscoped search across all clubs
 * const { data, isLoading } = useClubSearch(debouncedSearch);
 */
export function useClubSearch(
  search: string,
  filters?: Pick<ClubFilters, "committeeId" | "leagueId">,
) {
  return useQuery<ClubsPaginatedResponse, ApiError>({
    ...clubsQueries.search(search, filters),
  });
}

/**
 * Hook to fetch one club by id; idle while there is no id.
 *
 * The club filters read the chosen club's name from it, so the URL carries
 * the id alone.
 *
 * @param id - the club's id, or `undefined` for no club
 * @returns React Query result with the club
 *
 * @example
 * const { data: club } = useClub(filters.club);
 */
export function useClub(id: number | undefined) {
  return useQuery<ClubDetailed, ApiError>({
    // Disabled without an id, so the placeholder 0 never reaches the API.
    ...clubsQueries.detail(id ?? 0),
    enabled: id !== undefined,
  });
}

/**
 * The clubs playing now, followed every 30 seconds while the caller is
 * mounted.
 *
 * @returns TanStack's query result; `data.clubIds` once answered
 */
export function useLiveClubs() {
  return useQuery<LiveClubs, ApiError>(clubsQueries.live());
}
