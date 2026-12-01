// src/frontend/features/matches/hooks/useMatchesFilterState.ts
"use client";

import type { MatchFilters } from "@/features/matches/types/MatchFilters";
import { CATEGORY_LIST } from "@/shared/constants/categories";
import { COMPETITION_LEVEL_LIST } from "@/shared/constants/competition-levels";
import { GENDER_LIST } from "@/shared/constants/genders";
import { useFilterState } from "@/shared/hooks/useFilterState";
import {
  dateParam,
  enumParam,
  intParam,
  textParam,
} from "@/shared/utils/urlStateCodec";

/** The matches tab's query parameters, one codec each. */
const CODECS = {
  q: textParam,
  date: dateParam,
  category: enumParam(CATEGORY_LIST),
  gender: enumParam(GENDER_LIST),
  level: enumParam(COMPETITION_LEVEL_LIST),
  committee: intParam,
  league: intParam,
  division: intParam,
  pool: intParam,
  matchday: intParam,
};

const CASCADES = {
  category: ["pool"],
  gender: ["pool"],
  level: ["committee", "league"],
  committee: ["division"],
  league: ["division"],
  division: ["pool"],
  pool: ["matchday"],
} as const;

/**
 * The matches list's filters and pagination, in the query string.
 *
 * The competition filters cascade top-down — level, then committee or league,
 * then division, pool and matchday — and a new value clears everything below
 * it, whose options depended on it. A pool belongs to one championship, so
 * changing the category or gender clears it too.
 *
 * @returns the filters, `set`, pagination and `reset`; see `useFilterState`
 */
export function useMatchesFilterState() {
  return useFilterState(CODECS, CASCADES);
}

/** The matches list's filter values. */
export type MatchesFilterValues = ReturnType<
  typeof useMatchesFilterState
>["filters"];

/**
 * The matches list's filters as the API names its query parameters: the URL's
 * short names (`club`, `committee`, …) become the API's (`clubId`,
 * `committeeId`, …). The mapping sits beside the codecs so that a filter added
 * to one is added to the other.
 *
 * @param filters - the filter values from `useMatchesFilterState`
 * @returns the API filters, without pagination
 */
export function toMatchesApiFilters(
  filters: MatchesFilterValues,
): MatchFilters {
  return {
    search: filters.q,
    date: filters.date,
    category: filters.category,
    gender: filters.gender,
    level: filters.level,
    division: filters.division,
    committeeId: filters.committee,
    leagueId: filters.league,
    poolId: filters.pool,
    matchday: filters.matchday,
  };
}
