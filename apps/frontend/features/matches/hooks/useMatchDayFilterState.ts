// apps/frontend/features/matches/hooks/useMatchDayFilterState.ts
"use client";

import { CATEGORY_LIST } from "@/shared/constants/categories";
import { COMPETITION_LEVEL_LIST } from "@/shared/constants/competitionLevels";
import { GENDER_LIST } from "@/shared/constants/genders";
import { useFilterState } from "@/shared/hooks/useFilterState";
import { dateParam, enumParam, intParam } from "@/shared/utils/urlStateCodec";

/** The match day page's query parameters, one codec each. */
const CODECS = {
  date: dateParam,
  category: enumParam(CATEGORY_LIST),
  gender: enumParam(GENDER_LIST),
  level: enumParam(COMPETITION_LEVEL_LIST),
  committee: intParam,
  league: intParam,
};

/** A new level clears the committee or league chosen under the old one. */
const CASCADES = { level: ["committee", "league"] } as const;

/**
 * A page of championships, each holding all its matches of the day: 25 of
 * them is already a few hundred rows.
 */
const DAY_PAGE_SIZE = 25;

/**
 * The match day page's day, filters and page, in the query string. No `date`
 * means today.
 *
 * @returns the filters, `set`, pagination and `reset`; see `useFilterState`
 */
export function useMatchDayFilterState() {
  return useFilterState(CODECS, CASCADES, { defaultPageSize: DAY_PAGE_SIZE });
}

/** The match day page's filter values. */
export type MatchDayFilterValues = ReturnType<
  typeof useMatchDayFilterState
>["filters"];
