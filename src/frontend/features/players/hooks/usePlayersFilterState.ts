// src/frontend/features/players/hooks/usePlayersFilterState.ts
"use client";

import type { PlayerFilters } from "@/features/players/types/PlayerFilters";
import { CATEGORY_LIST } from "@/shared/constants/categories";
import { COMPETITION_LEVEL_LIST } from "@/shared/constants/competition-levels";
import { GENDER_LIST } from "@/shared/constants/genders";
import { useFilterState } from "@/shared/hooks/useFilterState";
import { enumParam, intParam, textParam } from "@/shared/utils/urlStateCodec";

/** The players tab's query parameters, one codec each. */
const CODECS = {
  q: textParam,
  club: intParam,
  clubName: textParam,
  category: enumParam(CATEGORY_LIST),
  gender: enumParam(GENDER_LIST),
  number: intParam,
  teamNumber: intParam,
  level: enumParam(COMPETITION_LEVEL_LIST),
  committee: intParam,
  league: intParam,
};

const CASCADES = {
  level: ["committee", "league"],
  committee: ["number", "teamNumber"],
  league: ["number", "teamNumber"],
} as const;

/**
 * The players list's filters and pagination, in the query string.
 *
 * Jersey and team numbers are offered per committee or league, so a new scope
 * clears them.
 *
 * @returns the filters, `set`, pagination and `reset`; see `useFilterState`
 */
export function usePlayersFilterState() {
  return useFilterState(CODECS, CASCADES);
}

/** The players list's filter values. */
export type PlayersFilterValues = ReturnType<
  typeof usePlayersFilterState
>["filters"];

/**
 * The players list's filters as the API names its query parameters: the URL's
 * short names (`club`, `committee`, …) become the API's (`clubId`,
 * `committeeId`, …). The mapping sits beside the codecs so that a filter added
 * to one is added to the other.
 *
 * @param filters - the filter values from `usePlayersFilterState`
 * @returns the API filters, without pagination
 */
export function toPlayersApiFilters(
  filters: PlayersFilterValues,
): PlayerFilters {
  return {
    search: filters.q,
    clubId: filters.club,
    category: filters.category,
    gender: filters.gender,
    number: filters.number,
    teamNumber: filters.teamNumber,
    level: filters.level,
    committeeId: filters.committee,
    leagueId: filters.league,
  };
}
