// apps/frontend/features/competitions/championships/api/championships.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";
import type { PaginatedResponse } from "@/shared/types/Pagination";

import type { Championship } from "../types/Championship";
import type { ChampionshipFilters } from "../types/ChampionshipFilters";

/** A championship only changes with a data refresh, not with play. */
const revalidate = ServerRevalidate.DEFAULT;

/**
 * The endpoint's largest page. An organiser runs at most 48 championships, and
 * no filter set the site uses matches more, so one page is all of them.
 */
const ALL_CHAMPIONSHIPS = 100;

/**
 * The championships endpoints, callable from a server component or from a
 * query function alike — server components call a method bare, query
 * functions pass TanStack's `signal`. Failures throw an `ApiError`; see
 * `request`.
 *
 * @example
 * const championships = await championshipsService.getAll({ leagueId: 3 });
 */
export const championshipsService = {
  /**
   * Every championship matching the filters. The endpoint is paginated; this
   * asks for its largest page, which holds every match of any filter set the
   * site uses.
   *
   * @param filters - filter criteria
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the championships
   */
  async getAll(
    filters?: ChampionshipFilters,
    signal?: AbortSignal,
  ): Promise<Championship[]> {
    const { items } = await request<PaginatedResponse<Championship>>(
      "/championships",
      {
        params: { ...filters, limit: ALL_CHAMPIONSHIPS },
        revalidate,
        signal,
      },
    );
    return items;
  },

  /**
   * One championship, with its organiser and level.
   *
   * @param id - the championship's id
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the championship — a 404 throws an `ApiError`
   */
  getById(id: number, signal?: AbortSignal): Promise<Championship> {
    return request(`/championships/${id}`, { revalidate, signal });
  },
};
