// apps/frontend/features/matches/api/matches.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";
import type { PaginatedResponse } from "@/shared/types/Pagination";
import type { ShotEvent } from "@/shared/types/ShotEvent";

import type { ChampionshipMatches } from "../types/ChampionshipMatches";
import type { Match } from "../types/Match";
import type { MatchDayFilters } from "../types/MatchDayFilters";
import type { MatchDays } from "../types/MatchDays";
import type { MatchDetail } from "../types/MatchDetail";
import type { MatchFilters } from "../types/MatchFilters";
import type { MatchPlayerStatsResponse } from "../types/MatchPlayerStats";

/** Everything here is written by the match scheduler. */
const revalidate = ServerRevalidate.LIVE;
/**
 * The lists, which give a live match its score so far. One match's page
 * refetches it in the browser and follows it from there, so `getById` keeps
 * the longer window.
 */
const listRevalidate = ServerRevalidate.SCORES;

/**
 * The matches endpoints, callable from a server component or from a query
 * function alike.
 *
 * Server components call a method bare; query functions pass TanStack's
 * `signal` so a superseded request is aborted. Failures throw an `ApiError` —
 * see `request`.
 *
 * @example
 * const match = await matchesService.getById(12345);
 */
export const matchesService = {
  /**
   * One page of matches matching the filters.
   *
   * @param filters - filter and pagination criteria
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the page, with its pagination
   */
  getAll(
    filters?: MatchFilters,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<Match>> {
    return request("/matches", {
      params: filters,
      revalidate: listRevalidate,
      signal,
    });
  },

  /**
   * One competition day's matches, grouped by championship, a page of
   * championships at a time, most prominent first.
   *
   * @param filters - the day, the competition filters and the page
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the page of championships, each with its matches of the day
   */
  getDay(
    filters: MatchDayFilters,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<ChampionshipMatches>> {
    return request("/matches/by-championship", {
      params: filters,
      revalidate: listRevalidate,
      signal,
    });
  },

  /**
   * The nearest competition days with a match before and after a date.
   *
   * @param date - the day to look around, `YYYY-MM-DD` in the competition's zone
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the previous and next match days, `null` on a side with none
   */
  getDays(date: string, signal?: AbortSignal): Promise<MatchDays> {
    return request("/matches/days", { params: { date }, revalidate, signal });
  },

  /**
   * One match, with its teams, venue and score by period.
   *
   * @param id - the match's id
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the match — a 404 throws an `ApiError`
   */
  getById(id: number, signal?: AbortSignal): Promise<MatchDetail> {
    return request(`/matches/${id}`, { revalidate, signal });
  },

  /**
   * Every match of a pool, unpaginated.
   *
   * Uses `/pools/:id/matches`, which returns a bare array. The paginated
   * `/matches?poolId=` returns `{ items, total, … }`, which does not match this
   * signature.
   *
   * @param poolId - the pool whose fixtures to fetch
   * @param signal - TanStack Query's `queryFn` signal
   * @returns every match in the pool — the caller slices for display
   */
  getByPoolId(poolId: number, signal?: AbortSignal): Promise<Match[]> {
    return request(`/pools/${poolId}/matches`, {
      revalidate: listRevalidate,
      signal,
    });
  },

  /**
   * Every shot a team took this season, for its shot chart.
   *
   * @param teamId - the team whose shots to fetch
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the team's shots: location and event type
   */
  getShotsByTeamId(teamId: number, signal?: AbortSignal): Promise<ShotEvent[]> {
    return request(`/teams/${teamId}/shots`, { revalidate, signal });
  },

  /**
   * Every shot a player took this season, for their shot chart.
   *
   * @param playerId - the player whose shots to fetch
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the player's shots: location and event type
   */
  getShotsByPlayerId(
    playerId: number,
    signal?: AbortSignal,
  ): Promise<ShotEvent[]> {
    return request(`/players/${playerId}/shots`, { revalidate, signal });
  },

  /**
   * Both teams' per-player box-score lines for one match.
   *
   * @param matchId - the match whose box score to fetch
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the box score — a 404 throws an `ApiError`
   */
  getPlayerStatsByMatchId(
    matchId: number,
    signal?: AbortSignal,
  ): Promise<MatchPlayerStatsResponse> {
    return request(`/matches/${matchId}/player-stats`, { revalidate, signal });
  },
};
