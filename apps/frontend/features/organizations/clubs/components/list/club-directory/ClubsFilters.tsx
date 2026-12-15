// apps/frontend/features/organizations/clubs/components/list/club-directory/ClubsFilters.tsx
"use client";

import { useTranslations } from "next-intl";

import { useDropUnknownLocation } from "@/features/organizations/hooks/useDropUnknownLocation";
import { useLocationOptions } from "@/features/organizations/hooks/useLocationOptions";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";
import type { ActiveFilterChip } from "@/shared/components/filters/ActiveFilterChips";
import { FiltersShell } from "@/shared/components/filters/FiltersShell";
import { DebouncedSearchField } from "@/shared/components/forms/DebouncedSearchField";
import { Select } from "@/shared/components/forms/Select";
import { Grid } from "@/shared/components/primitives/Grid";
import type { FilterProps } from "@/shared/hooks/useFilterState";

import type { ClubsFilterValues } from "./useClubsFilterState";

/**
 * The clubs list's controls: the name search, then the league → committee
 * cascade.
 *
 * The search is the panel's `lead`, so it stays in view on a phone, where the
 * location filters fold into a sheet: finding a club by name is what the page
 * is for. Resetting clears the location filters, the ones the chips list; the
 * search has its own clear button.
 *
 * Holds no state: values and `set` come from the caller's filter hook. The
 * committee select is gated on a league being chosen, because committees are
 * only meaningful once a league scopes them.
 */
export function ClubsFilters({ filters, set }: FilterProps<ClubsFilterValues>) {
  const tCommon = useTranslations("common");
  const tOrganizations = useTranslations("organizations");

  const { q, league, committee } = filters;

  const locationOptions = useLocationOptions({ leagueId: league });
  const {
    leagues,
    committees,
    error: locationError,
    retry: retryLocation,
  } = locationOptions;

  useDropUnknownLocation(locationOptions, { filters, set });

  const leagueOptions = [
    { value: undefined, label: tCommon("filters.allLeagues") },
    ...leagues.map((option) => ({ value: option.id, label: option.name })),
  ];

  const committeeOptions = [
    { value: undefined, label: tCommon("filters.allCommittees") },
    ...committees.map((option) => ({ value: option.id, label: option.name })),
  ];

  const selectedLeague = leagues.find((option) => option.id === league);
  const selectedCommittee = committees.find(
    (option) => option.id === committee,
  );

  const chips = [
    league && {
      key: "league",
      label: selectedLeague?.name ?? String(league),
      onRemove: () => set({ league: undefined }),
    },
    committee && {
      key: "committee",
      label: selectedCommittee?.name ?? String(committee),
      onRemove: () => set({ committee: undefined }),
    },
  ].filter(Boolean) as ActiveFilterChip[];

  return (
    <FiltersShell
      lead={
        <DebouncedSearchField
          labels={{ clear: tCommon("clearSearch") }}
          label={tOrganizations("clubs.searchLabel")}
          value={q ?? ""}
          onChange={(value) => set({ q: value })}
          onClear={() => set({ q: undefined })}
          placeholder={tOrganizations("clubs.searchPlaceholder")}
        />
      }
      chips={chips}
      onReset={() => set({ league: undefined, committee: undefined })}
      title={tOrganizations("clubs.locationFilters")}
    >
      {locationError && (
        <ErrorMessage
          message={tCommon("errors.fetchLeagueOrCommittee")}
          onRetry={retryLocation}
        />
      )}

      {/* One column beside the results at lg; two on a tablet. */}
      <Grid columns={{ base: 1, md: 2, lg: 1 }} gap={4}>
        <Select
          label={tCommon("filters.leagues")}
          options={leagueOptions}
          value={league}
          onChange={(league) => set({ league })}
        />

        {/* Committees are only meaningful once a league scopes them. */}
        {league && (
          <Select
            label={tCommon("filters.committees")}
            options={committeeOptions}
            value={committee}
            onChange={(committee) => set({ committee })}
          />
        )}
      </Grid>
    </FiltersShell>
  );
}
