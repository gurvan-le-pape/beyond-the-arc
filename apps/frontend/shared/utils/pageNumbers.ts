// apps/frontend/shared/utils/pageNumbers.ts

/** One slot of a page list: a page number, or a gap standing for skipped pages. */
export type PageSlot = number | "gap";

/**
 * The pages a pagination control lists: every page when there are at most
 * five, otherwise the first, the last, and the current page with its two
 * neighbours, with a gap wherever pages are skipped.
 *
 * @param current - the current page, counting from one
 * @param total - the number of pages
 * @returns the slots, in order
 *
 * @example
 * pageNumbers(6, 12) // [1, "gap", 5, 6, 7, "gap", 12]
 */
export function pageNumbers(current: number, total: number): PageSlot[] {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);

  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  const middle = Array.from({ length: end - start + 1 }, (_, i) => start + i);

  return [
    1,
    ...(start > 2 ? (["gap"] as const) : []),
    ...middle,
    ...(end < total - 1 ? (["gap"] as const) : []),
    total,
  ];
}
