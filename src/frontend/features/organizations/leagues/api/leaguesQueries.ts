// src/frontend/features/organizations/leagues/api/leaguesQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import { CACHE_TIERS } from "@/shared/constants/cache-tiers";

import { leaguesService } from "./leagues.service";
import { leaguesKeys } from "./leaguesKeys";

/**
 * Query options for every leagues request: key, fetcher and cache policy in
 * one object, spread by the hooks in `useLeagues.ts`, so call sites cannot
 * disagree on any of the three. The pattern is described in
 * `docs/frontend.md`.
 */
export const leaguesQueries = {
  /**
   * Query options for fetching all leagues.
   *
   * Keyed on the `lists()` rung even though the list takes no filters. Keying
   * it on `all` — the tempting reading of "there are no filters" — puts it
   * *above* the rung, so `invalidateQueries({ queryKey: leaguesKeys.lists() })`
   * would miss it. Every feature keys its list this way.
   *
   * @example
   * useQuery(leaguesQueries.list())
   *
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  list: () => ({
    queryKey: leaguesKeys.lists(),
    queryFn: ({ signal }: QueryFunctionContext) =>
      leaguesService.getAll(signal),
    ...CACHE_TIERS.leagues,
  }),
} as const;
