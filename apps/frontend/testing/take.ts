// apps/frontend/testing/take.ts
/** A tuple of `N` items of `T`. */
type Tuple<T, N extends number, R extends T[] = []> = R["length"] extends N
  ? R
  : Tuple<T, N, [...R, T]>;

/**
 * The first `count` items of a list a test reads, typed as present: rows or
 * cells off the screen, or a fixture's entries.
 *
 * @param list - the items
 * @param count - how many the test needs
 * @returns the first `count` items
 * @throws Error if the list is shorter, so the test fails on what is missing
 *   rather than on an `undefined` further down
 */
export function take<T, N extends number>(
  list: readonly T[],
  count: N,
): Tuple<T, N> {
  if (list.length < count) {
    throw new Error(`Expected at least ${count} items, got ${list.length}.`);
  }
  return list.slice(0, count) as Tuple<T, N>;
}
