// apps/frontend/features/organizations/committees/api/committees.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";

import type { Committee, CommitteeDetail } from "../types/Committee";
import type { CommitteeFilters } from "../types/CommitteeFilters";

/** Committees are static reference data. */
const revalidate = ServerRevalidate.REFERENCE;

/**
 * The committees endpoints, callable from a server component or from a query
 * function alike — server components call a method bare, query functions pass
 * TanStack's `signal`. Failures throw an `ApiError`; see `request`.
 *
 * @example
 * const committees = await committeesService.getAll({ leagueId: 3 });
 */
export const committeesService = {
  /**
   * Every committee matching the filters, unpaginated.
   *
   * @param filters - the league to narrow to
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the committees, or `[]`
   */
  getAll(
    filters?: CommitteeFilters,
    signal?: AbortSignal,
  ): Promise<Committee[]> {
    return request("/committees", { params: filters, revalidate, signal });
  },

  /**
   * One committee, with every one of its clubs.
   *
   * @param id - the committee's id
   * @param signal - TanStack Query's `queryFn` signal
   * @returns the committee and its clubs — a 404 throws an `ApiError`
   */
  getById(id: number, signal?: AbortSignal): Promise<CommitteeDetail> {
    return request(`/committees/${id}`, { revalidate, signal });
  },
};
