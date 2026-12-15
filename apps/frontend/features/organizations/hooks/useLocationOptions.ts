// apps/frontend/features/organizations/hooks/useLocationOptions.ts
"use client";

import { useCommittees } from "@/features/organizations/committees/api/useCommittees";
import { useLeagues } from "@/features/organizations/leagues/api/useLeagues";
import {
  committeeLabel,
  compareDepartments,
  departmentCode,
} from "@/features/organizations/utils/organiser";

/** A league or committee as a location picker offers it. */
export interface LocationOption {
  readonly id: number;
  /** The place it covers: "Bretagne", "69 · Rhône". */
  readonly name: string;
}

/**
 * The league and committee options a location filter offers, plus the first
 * error either lookup produced and a `retry` that re-runs it.
 *
 * Data only — the selection itself lives in the caller's filter state. Each
 * option is named by its place, as the organisation pages and the clubs table
 * name it: a league by its region, alphabetically; a committee by its
 * department, in department order.
 *
 * Both lists come from the unscoped queries, which every caller shares. Pass
 * `leagueId` to keep only that league's committees, which is what a league →
 * committee cascade needs.
 *
 * @param params - `leagueId` keeps only that league's committees
 * @returns the two option lists, whether each has loaded, the first error either lookup produced, and a `retry` for it
 */
export function useLocationOptions(params?: { leagueId?: number }) {
  const {
    data: allCommittees = [],
    isSuccess: committeesLoaded,
    error: committeesError,
    refetch: refetchCommittees,
  } = useCommittees();
  const {
    data: allLeagues = [],
    isSuccess: leaguesLoaded,
    error: leaguesError,
    refetch: refetchLeagues,
  } = useLeagues();

  const leagueId = params?.leagueId;
  const committees: LocationOption[] = allCommittees
    .filter((c) => leagueId === undefined || c.leagueId === leagueId)
    .sort((a, b) => compareDepartments(departmentCode(a), departmentCode(b)))
    .map((c) => ({ id: c.id, name: committeeLabel(c) }));
  const leagues: LocationOption[] = allLeagues
    .map((l) => ({ id: l.id, name: l.region.name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return {
    committees,
    leagues,
    committeesLoaded,
    leaguesLoaded,
    error: committeesError ?? leaguesError ?? null,
    // Re-runs only the lookup that failed: the other one's list is already on
    // screen, and refetching it would be a request nobody asked for.
    retry: () =>
      Promise.all([
        committeesError ? refetchCommittees() : undefined,
        leaguesError ? refetchLeagues() : undefined,
      ]),
  };
}
