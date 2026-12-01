// src/frontend/features/competitions/championships/components/list/championships-overview/useOrganisers.ts
import { useCommittees } from "@/features/organizations/committees/api/useCommittees";
import { useLeagues } from "@/features/organizations/leagues/api/useLeagues";
import {
  compareDepartments,
  organiserFromCommittee,
  organiserFromLeague,
} from "@/features/organizations/utils/organiser";
import { CompetitionLevel } from "@/shared/constants/competition-levels";

export type OrganiserLevel =
  | typeof CompetitionLevel.REGIONAL
  | typeof CompetitionLevel.DEPARTMENTAL;

/**
 * The organisers of one level's championships: the leagues for regional,
 * the committees for departmental, in the order the list shows them.
 *
 * Both lookups run whatever the level, so switching tabs finds them cached.
 *
 * @param level - the tab's level
 * @returns the organisers, sorted, with whether the lookup is loading, its
 *   error and retry
 */
export function useOrganisers(level: OrganiserLevel) {
  const leaguesQuery = useLeagues();
  const committeesQuery = useCommittees();
  const leagues = leaguesQuery.data ?? [];
  const regionOf = new Map(leagues.map((l) => [l.id, l.region.name]));

  if (level === CompetitionLevel.REGIONAL) {
    return {
      organisers: leagues
        .map(organiserFromLeague)
        .sort((a, b) => a.name.localeCompare(b.name)),
      isLoading: leaguesQuery.isLoading,
      error: leaguesQuery.error,
      retry: leaguesQuery.refetch,
    };
  }

  return {
    organisers: (committeesQuery.data ?? [])
      .map((committee) =>
        organiserFromCommittee(committee, regionOf.get(committee.leagueId)),
      )
      .sort((a, b) => compareDepartments(a.code, b.code)),
    isLoading: committeesQuery.isLoading || leaguesQuery.isLoading,
    error: committeesQuery.error ?? leaguesQuery.error,
    retry: () =>
      Promise.all([committeesQuery.refetch(), leaguesQuery.refetch()]),
  };
}
