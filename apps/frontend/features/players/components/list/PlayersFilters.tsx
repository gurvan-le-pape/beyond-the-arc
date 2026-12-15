// apps/frontend/features/players/components/list/PlayersFilters.tsx
"use client";

import { useTranslations } from "next-intl";

import { useClub } from "@/features/organizations/clubs/api/useClubs";
import { ClubComboBoxFilter } from "@/features/organizations/clubs/components/ClubComboBoxFilter";
import { useDropUnknownLocation } from "@/features/organizations/hooks/useDropUnknownLocation";
import { useLocationOptions } from "@/features/organizations/hooks/useLocationOptions";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";
import type { ActiveFilterChip } from "@/shared/components/filters/ActiveFilterChips";
import { CategoryGenderSelects } from "@/shared/components/filters/CategoryGenderSelects";
import { FiltersShell } from "@/shared/components/filters/FiltersShell";
import { LevelLocationFilters } from "@/shared/components/filters/LevelLocationFilters";
import { useCommonFilterChips } from "@/shared/components/filters/useCommonFilterChips";
import { DebouncedSearchField } from "@/shared/components/forms/DebouncedSearchField";
import { NumberField } from "@/shared/components/forms/NumberField";
import { Grid } from "@/shared/components/primitives/Grid";
import type { FilterProps } from "@/shared/hooks/useFilterState";

import type { PlayersFilterValues } from "../../hooks/usePlayersFilterState";

interface PlayersFiltersProps extends FilterProps<PlayersFilterValues> {
  readonly onReset: () => void;
}

/**
 * The filter panel for the players list — name search, club, category, gender,
 * jersey and team number, and the level → committee/league cascade.
 *
 * The name search is the panel's `lead`, so it stays in view on a phone, where
 * the other filters fold into a sheet.
 *
 * Holds no state of its own: `filters` and `set` come from
 * `usePlayersFilterState`, which also owns the reset-to-page-1 behaviour. Wiring
 * it to hand-rolled state instead loses that.
 *
 * Committees and leagues are fetched here by `useLocationOptions`; a failure
 * surfaces inline with a retry and the rest of the panel stays usable. Jersey
 * and team numbers are typed, so they need no options.
 */
export function PlayersFilters({ filters, set, onReset }: PlayersFiltersProps) {
  const tPlayers = useTranslations("players");
  const tCommon = useTranslations("common");
  const tTeams = useTranslations("teams");

  const locationOptions = useLocationOptions();
  const {
    committees,
    leagues,
    error: locationError,
    retry: retryLocation,
  } = locationOptions;

  const { q, club, number, teamNumber, committee, league } = filters;

  useDropUnknownLocation(locationOptions, { filters, set });
  const clubName = useClub(club).data?.name;

  const { categoryGenderChips, levelLocationChips } = useCommonFilterChips({
    filters,
    set,
    committees,
    leagues,
  });

  const chips = [
    q && {
      key: "name",
      label: `"${q}"`,
      onRemove: () => set({ q: undefined }),
    },
    club && {
      key: "club",
      // The id while the club loads.
      label: clubName ?? String(club),
      onRemove: () => set({ club: undefined }),
    },
    ...categoryGenderChips,
    number && {
      key: "number",
      label: `#${number}`,
      onRemove: () => set({ number: undefined }),
    },
    teamNumber && {
      key: "teamNumber",
      label: tTeams("teamNumber", { number: teamNumber }),
      onRemove: () => set({ teamNumber: undefined }),
    },
    ...levelLocationChips,
  ].filter(Boolean) as ActiveFilterChip[];

  return (
    <FiltersShell
      lead={
        <DebouncedSearchField
          labels={{ clear: tCommon("clearSearch") }}
          label={tPlayers("filters.searchName")}
          value={q ?? ""}
          placeholder={tPlayers("filters.searchNamePlaceholder")}
          onChange={(value) => set({ q: value })}
          onClear={() => set({ q: undefined })}
        />
      }
      chips={chips}
      onReset={onReset}
      title={tPlayers("label")}
    >
      {locationError && (
        <ErrorMessage
          message={tCommon("errors.fetchLeagueOrCommittee")}
          onRetry={retryLocation}
        />
      )}

      <Grid columns={{ base: 1, md: 2, lg: 4 }} gap={4}>
        <ClubComboBoxFilter
          committeeId={committee}
          leagueId={league}
          clubId={club}
          onChange={(club) => set({ club })}
        />

        <CategoryGenderSelects filters={filters} set={set} />

        <NumberField
          label={tCommon("filters.playerNumbers")}
          value={number}
          onChange={(number) => set({ number })}
          minValue={1}
          placeholder={tCommon("filters.allPlayerNumbers")}
        />
        <NumberField
          label={tCommon("filters.teamNumbers")}
          value={teamNumber}
          onChange={(teamNumber) => set({ teamNumber })}
          minValue={1}
          placeholder={tCommon("filters.allTeamNumbers")}
        />

        <LevelLocationFilters
          filters={filters}
          set={set}
          committees={committees}
          leagues={leagues}
        />
      </Grid>
    </FiltersShell>
  );
}
