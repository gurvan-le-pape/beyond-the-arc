// apps/frontend/features/organizations/hooks/useDropUnknownLocation.ts
"use client";

import { useEffect } from "react";

import type { FilterProps } from "@/shared/hooks/useFilterState";

import type { useLocationOptions } from "./useLocationOptions";

interface LocationValues {
  league: number | undefined;
  committee: number | undefined;
}

/**
 * Clears a selected value that its option list does not contain — a stale or
 * hand-edited link such as `?league=999` — so the filter applied to the list
 * and the picker showing it agree.
 *
 * Waits for `isLoaded`: before the options arrive every value is unknown, and
 * clearing then would wipe the filter a deep link asked for.
 *
 * @param value - the selected value, `undefined` when none is
 * @param knownValues - the values the option list offers
 * @param isLoaded - whether `knownValues` is the loaded list for this selection
 * @param clear - removes the value, e.g. a filter setter called with `undefined`
 */
function useDropUnknownValue<T>(
  value: T | undefined,
  knownValues: readonly T[],
  isLoaded: boolean,
  clear: () => void,
) {
  const isUnknown =
    isLoaded && value !== undefined && !knownValues.includes(value);

  useEffect(() => {
    if (isUnknown) clear();
  }, [isUnknown, clear]);
}

/**
 * Clears a league or committee id that the loaded lists do not contain, so a
 * stale link does not filter by a location no picker can show.
 *
 * Pair it with the `useLocationOptions` call that feeds the same pickers: on
 * the clubs directory committees are narrowed to the selected league, so a
 * committee from another league is dropped too.
 *
 * @param options - the result of that `useLocationOptions` call
 * @param selection - the current ids and `set`
 */
export function useDropUnknownLocation(
  options: ReturnType<typeof useLocationOptions>,
  { filters: { league, committee }, set }: FilterProps<LocationValues>,
) {
  useDropUnknownValue(
    league,
    options.leagues.map((option) => option.id),
    options.leaguesLoaded,
    () => set({ league: undefined }),
  );
  useDropUnknownValue(
    committee,
    options.committees.map((option) => option.id),
    options.committeesLoaded,
    () => set({ committee: undefined }),
  );
}
