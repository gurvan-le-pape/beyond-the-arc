// src/frontend/features/players/api/usePlayers.ts
import { useQuery } from "@tanstack/react-query";

import type { ApiError } from "@/shared/types/Api";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { Player } from "../types/Player";
import type { PlayerDetail } from "../types/PlayerDetail";
import type { PlayerFilters } from "../types/PlayerFilters";
import type { PlayerSearchFilters } from "../types/PlayerSearchFilters";
import { playersQueries } from "./playersQueries";

/**
 * Hook to fetch all players with optional filters and pagination.
 *
 * @param filters - Optional filter criteria (name, category, gender, etc.)
 * @param options - Additional query options
 * @returns React Query result with paginated players data
 *
 * @example
 * const { data: playersData, isLoading } = usePlayers({ leagueId: 1, page: 1 });
 */
export function usePlayers(
  filters?: PlayerFilters,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedResponse<Player>, ApiError>({
    ...playersQueries.list(filters),
    enabled: options?.enabled ?? true,
  });
}

/**
 * Hook to fetch one player with their season stats.
 *
 * @param id - The player ID
 * @returns React Query result with the player
 *
 * @example
 * const { data: player, isLoading } = usePlayer(123);
 */
export function usePlayer(id: number) {
  return useQuery<PlayerDetail, ApiError>(playersQueries.detail(id));
}

/**
 * Hook to search players by name, for autocomplete dropdowns.
 *
 * Disabled until `search` reaches `minLength`, so an empty or one-character
 * box issues no request.
 *
 * `excludeId` is applied through `select` rather than in the request or the
 * query key: it drops one already-fetched row, so two dropdowns searching the
 * same term share one cache entry and each still hides its own player.
 *
 * @param search - Name fragment to search for (debounce this at the call site)
 * @param filters - Optional gender/category scoping, plus a client-side excludeId
 * @returns React Query result with the matching players
 *
 * @example
 * const debounced = useDebounce(query, 400);
 * const { data = [], isLoading } = usePlayerSearch(debounced, { excludeId });
 */
export function usePlayerSearch(
  search: string,
  filters?: PlayerSearchFilters & { excludeId?: number; minLength?: number },
) {
  const { excludeId, minLength = 2, ...searchFilters } = filters ?? {};
  const trimmed = search.trim();

  return useQuery<Player[], ApiError, Player[]>({
    ...playersQueries.search(trimmed, searchFilters),
    enabled: trimmed.length >= minLength,
    select: (players) =>
      excludeId === undefined
        ? players
        : players.filter((player) => player.id !== excludeId),
  });
}
