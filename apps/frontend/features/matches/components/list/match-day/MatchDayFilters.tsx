// apps/frontend/features/matches/components/list/match-day/MatchDayFilters.tsx
"use client";

import { useTranslations } from "next-intl";

import type { MatchDayFilterValues } from "@/features/matches/hooks/useMatchDayFilterState";
import { useDropUnknownLocation } from "@/features/organizations/hooks/useDropUnknownLocation";
import { useLocationOptions } from "@/features/organizations/hooks/useLocationOptions";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";
import { CategoryGenderSelects } from "@/shared/components/filters/CategoryGenderSelects";
import { FiltersShell } from "@/shared/components/filters/FiltersShell";
import { LevelLocationFilters } from "@/shared/components/filters/LevelLocationFilters";
import { useCommonFilterChips } from "@/shared/components/filters/useCommonFilterChips";
import { Grid } from "@/shared/components/primitives/Grid";
import type { FilterProps } from "@/shared/hooks/useFilterState";

interface MatchDayFiltersProps extends FilterProps<MatchDayFilterValues> {
  readonly onReset: () => void;
}

/**
 * The day page's filters: category, gender, and the level → committee or
 * league cascade. The day itself is set by the day bar, not here.
 */
export function MatchDayFilters({
  filters,
  set,
  onReset,
}: MatchDayFiltersProps) {
  const tMatches = useTranslations("matches");
  const tCommon = useTranslations("common");
  const locationOptions = useLocationOptions();
  const { committees, leagues, error, retry } = locationOptions;

  useDropUnknownLocation(locationOptions, { filters, set });

  const { categoryGenderChips, levelLocationChips } = useCommonFilterChips({
    filters,
    set,
    committees,
    leagues,
  });

  return (
    <FiltersShell
      chips={[...categoryGenderChips, ...levelLocationChips]}
      onReset={onReset}
      title={tMatches("label")}
    >
      {error && (
        <ErrorMessage
          message={tCommon("errors.fetchLeagueOrCommittee")}
          onRetry={retry}
        />
      )}
      <Grid columns={{ base: 1, md: 2, lg: 4 }} gap={4}>
        <CategoryGenderSelects filters={filters} set={set} />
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
