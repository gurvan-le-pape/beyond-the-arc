// apps/backend/common/utils/pagination.util.ts
export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

/**
 * Upper bound on `page`.
 *
 * `@Min(1)` alone leaves the high end open: `?page=2147483648` would be
 * accepted and echoed straight back in the response body — past what a
 * Postgres int4 can hold, on an API whose largest collection is under 5,000
 * rows. 100_000 pages is far beyond any real result set at the maximum limit
 * and keeps the offset arithmetic inside int4.
 */
export const MAX_PAGE_NUMBER = 100_000;

export interface ResolvedPagination {
  page: number;
  limit: number;
  skip: number;
  take: number;
}

/**
 * Applies the shared pagination defaults and derives skip/take.
 *
 * Bounds (page >= 1, limit <= MAX_PAGE_LIMIT) are enforced upstream by
 * PaginationQueryDto validation, so this only fills defaults.
 *
 * The query using `skip`/`take` must end its `orderBy` with `id`: rows that
 * tie on the sort key come back in no fixed order, so pages would overlap.
 */
export function resolvePagination(query: {
  page?: number;
  limit?: number;
}): ResolvedPagination {
  const page = query.page ?? 1;
  const limit = query.limit ?? DEFAULT_PAGE_LIMIT;

  return { page, limit, skip: (page - 1) * limit, take: limit };
}

/** One page of a list: the envelope every paginated endpoint returns. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * Wraps one page of `items` in the pagination envelope. `total` is the count
 * over every page; `totalPages` is 0 when there are no rows.
 */
export function toPage<T>(
  items: T[],
  total: number,
  { page, limit }: Pick<ResolvedPagination, "page" | "limit">,
): Page<T> {
  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}
