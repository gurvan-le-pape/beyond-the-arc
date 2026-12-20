// apps/frontend/features/organizations/clubs/api/clubs.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";

import type { ClubBasic } from "../types/ClubBasic";
import type { ClubDetailed } from "../types/ClubDetailed";
import type { ClubFilters } from "../types/ClubFilters";
import type { ClubsPaginatedResponse } from "../types/ClubsPaginatedResponse";
import type { ClubTeamStanding } from "../types/ClubTeamStanding";
import type { LiveClubs } from "../types/LiveClubs";

/** Clubs and their geography are static reference data. */
const revalidate = ServerRevalidate.REFERENCE;

/**
 * The clubs endpoints, callable from a server component or from a query
 * function alike — server components call a method bare, query functions pass
 * TanStack's `signal`. Failures throw an `ApiError`; see `request`.
 *
 * @example
 * const club = await clubsService.getById(42);
 */
export const clubsService = {
  /**
   * One page of clubs matching the filters.
   *
   * @param filters - filter and pagination criteria
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the page, with its pagination
   */
  getAll(
    filters?: ClubFilters,
    signal?: AbortSignal,
  ): Promise<ClubsPaginatedResponse> {
    return request("/clubs", { params: filters, revalidate, signal });
  },

  /**
   * One club, with its teams and their championships.
   *
   * @param id - the club's id
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the club — a 404 throws an `ApiError`
   */
  getById(id: number, signal?: AbortSignal): Promise<ClubDetailed> {
    return request(`/clubs/${id}`, { revalidate, signal });
  },

  /**
   * The club's teams' ranks as they stand, each match being played counted at
   * its current score: they move every 5 s, so they are kept no longer.
   *
   * @param id - the club's id
   * @returns a row per team, by team id; none for an unknown club
   */
  getStandings(id: number): Promise<ClubTeamStanding[]> {
    return request(`/clubs/${id}/standings`, {
      revalidate: ServerRevalidate.SCORES,
    });
  },

  /**
   * Every club, unpaginated and with coordinates, for the map's markers.
   *
   * @param signal - TanStack Query's `queryFn` signal
   * @returns every club
   */
  getAllClubs(signal?: AbortSignal): Promise<ClubBasic[]> {
    return request("/clubs/all", { revalidate, signal });
  },

  /**
   * The clubs with a team in a match being played, for the map to light up.
   * Asked for in the browser only, while the map is open.
   *
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the IDs of the clubs playing now
   */
  getLive(signal?: AbortSignal): Promise<LiveClubs> {
    return request("/clubs/live", {
      revalidate: ServerRevalidate.SCORES,
      signal,
    });
  },
};
