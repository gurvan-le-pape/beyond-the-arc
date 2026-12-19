// apps/frontend/shared/hooks/useFilterState.ts
"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import {
  type FilterCascades,
  withDependentsCleared,
} from "@/shared/utils/filterCascade";
import {
  decodeUrlState,
  encodeUrlState,
  intParam,
  pageSizeParam,
  type UrlCodecs,
} from "@/shared/utils/urlStateCodec";

const DEFAULT_PAGE_SIZE = 50;

const PAGING = { page: intParam, size: pageSizeParam };

/** The decoded value of each filter, keyed by its query parameter. */
export type FilterValues<T> = { [K in keyof T]: T[K] | undefined };

/** What a filter panel, or a shared piece of one, reads and writes. */
export interface FilterProps<V> {
  readonly filters: V;
  readonly set: (patch: Partial<V>) => void;
}

/**
 * Page state kept in the query string, so a filtered view survives a reload,
 * the back button and a shared link.
 *
 * `update` takes a partial state and writes it through the History API, which
 * Next keeps `useSearchParams` in sync with. A router navigation would fetch
 * the page from the server on every change, for a query string only the client
 * reads — so a page using this must not read `searchParams` on the server.
 * Each update starts from the live URL, so several in one event build on each
 * other. The URL is replaced, not pushed: refining a filter is not a new page
 * in the history.
 *
 * Needs a Suspense boundary above it, like any `useSearchParams` caller.
 *
 * @param codecs - One codec per state key; the key is the parameter name
 * @returns The decoded state and the update function
 */
function useUrlState<T>(codecs: UrlCodecs<T>) {
  const searchParams = useSearchParams();

  const state = useMemo(
    () => decodeUrlState(new URLSearchParams(searchParams.toString()), codecs),
    [searchParams, codecs],
  );

  const update = useCallback(
    (patch: Partial<{ [K in keyof T]: T[K] | undefined }>) => {
      const query = encodeUrlState(
        new URLSearchParams(globalThis.location.search),
        codecs,
        patch,
      ).toString();
      globalThis.history.replaceState(
        null,
        "",
        query ? `?${query}` : globalThis.location.pathname,
      );
    },
    [codecs],
  );

  return { state, update };
}

/**
 * A list's filters and pagination, kept in the query string so a filtered list
 * survives a reload and the back button, and can be shared as a link.
 *
 * `set` takes any subset of the filters and writes it as one URL update. It
 * also clears every filter that depends on a changed one, transitively through
 * `cascades` — a new level clears the committee, which clears the divisions
 * under it — and goes back to page 1. A caller never resets either by hand.
 *
 * Page size defaults to 50, or `defaultPageSize`, and is left out of the URL
 * at that value; `reset` clears every filter but keeps the page size.
 *
 * @param codecs - one codec per filter; the key is the query parameter
 * @param cascades - the filters each one clears when it changes
 * @param options - `defaultPageSize`, one of `PAGE_SIZES`, for a list whose
 *   items are larger than a row
 * @returns the filter values and `set`, the page and page size with their
 *   setters, and `reset`
 */
export function useFilterState<T>(
  codecs: UrlCodecs<T>,
  cascades: FilterCascades<NoInfer<T>>,
  { defaultPageSize = DEFAULT_PAGE_SIZE }: { defaultPageSize?: number } = {},
) {
  const allCodecs = useMemo(() => ({ ...codecs, ...PAGING }), [codecs]);
  const { state, update } = useUrlState(allCodecs);
  const { page, size, ...filters } = state;

  const set = useCallback(
    (patch: Partial<FilterValues<T>>) => {
      update({ ...withDependentsCleared(patch, cascades), page: undefined });
    },
    [update, cascades],
  );

  const setPage = useCallback(
    (next: number) => update({ page: next > 1 ? next : undefined }),
    [update],
  );

  const setPageSize = useCallback(
    (next: number) =>
      update({
        size: next === defaultPageSize ? undefined : next,
        page: undefined,
      }),
    [update, defaultPageSize],
  );

  const reset = useCallback(
    () =>
      set(
        Object.fromEntries(
          Object.keys(codecs).map((key) => [key, undefined]),
        ) as Partial<FilterValues<T>>,
      ),
    [set, codecs],
  );

  return {
    filters: filters as FilterValues<T>,
    set,
    page: page ?? 1,
    pageSize: size ?? defaultPageSize,
    setPage,
    setPageSize,
    reset,
  };
}
