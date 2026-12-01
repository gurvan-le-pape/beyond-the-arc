// src/frontend/features/teams/hooks/useTeamsFilterState.ts
"use client";

import type { TeamFilters } from "@/features/teams/types/TeamFilters";
import { CATEGORY_LIST } from "@/shared/constants/categories";
import { COMPETITION_LEVEL_LIST } from "@/shared/constants/competition-levels";
import { GENDER_LIST } from "@/shared/constants/genders";
import { useFilterState } from "@/shared/hooks/useFilterState";
import { enumParam, intParam, textParam } from "@/shared/utils/urlStateCodec";

/** The teams tab's query parameters, one codec each. */
const CODECS = {
  club: intParam,
  clubName: textParam,
  number: intParam,
  category: enumParam(CATEGORY_LIST),
  gender: enumParam(GENDER_LIST),
  level: enumParam(COMPETITION_LEVEL_LIST),
  committee: intParam,
  league: intParam,
  division: intParam,
  pool: intParam,
};

const CASCADES = {
  category: ["pool"],
  gender: ["pool"],
  level: ["committee", "league"],
  committee: ["number", "division"],
  league: ["number", "division"],
  division: ["pool"],
} as const;

/**
 * The teams list's filters and pagination, in the query string.
 *
 * Team numbers and divisions are offered per committee or league, and pools
 * per division, so a new scope clears them. A pool belongs to one
 * championship, so changing the category or gender clears it too.
 *
 * @returns the filters, `set`, pagination and `reset`; see `useFilterState`
 */
export function useTeamsFilterState() {
  return useFilterState(CODECS, CASCADES);
}

/** The teams list's filter values. */
export type TeamsFilterValues = ReturnType<
  typeof useTeamsFilterState
>["filters"];

/**
 * The teams list's filters as the API names its query parameters: the URL's
 * short names (`club`, `committee`, …) become the API's (`clubId`,
 * `committeeId`, …). The mapping sits beside the codecs so that a filter added
 * to one is added to the other.
 *
 * @param filters - the filter values from `useTeamsFilterState`
 * @returns the API filters, without pagination
 */
export function toTeamsApiFilters(filters: TeamsFilterValues): TeamFilters {
  return {
    clubId: filters.club,
    number: filters.number,
    category: filters.category,
    gender: filters.gender,
    level: filters.level,
    committeeId: filters.committee,
    leagueId: filters.league,
    division: filters.division,
    poolId: filters.pool,
  };
}
