// apps/frontend/features/organizations/clubs/components/ClubComboBoxFilter.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  useClub,
  useClubSearch,
} from "@/features/organizations/clubs/api/useClubs";
import { ComboBox } from "@/shared/components/primitives/ComboBox";
import { useDebounce } from "@/shared/hooks/useDebounce";

interface ClubComboBoxFilterProps {
  readonly committeeId: number | undefined;
  readonly leagueId: number | undefined;
  readonly clubId: number | undefined;
  /** Called with the chosen club's id, or `undefined` when cleared. */
  readonly onChange: (clubId: number | undefined) => void;
}

/**
 * Debounced club search combo box for the filter panels: searches clubs scoped
 * to the selected committee/league and reports the chosen club's id back.
 * Owns its own search input state.
 *
 * **The chosen club's name comes from its id** (`useClub`), not from the
 * search: once the search is cleared its results seldom include the chosen
 * club. Right after a pick the name is already in the results, so the field
 * does not wait for the club to load.
 *
 * **A failed search is reported in the list, not in place of the field**, so
 * what was typed and the club already chosen both stay. Editing the text runs
 * the search again. There is no separate retry button: reaching one means
 * leaving the field, and leaving it resets the text, which drops the failed
 * search anyway.
 */
export function ClubComboBoxFilter({
  committeeId,
  leagueId,
  clubId,
  onChange,
}: ClubComboBoxFilterProps) {
  const tCommon = useTranslations("common");

  const [clubSearch, setClubSearch] = useState("");
  const debouncedClubSearch = useDebounce(clubSearch);
  const {
    data: clubData,
    isLoading: clubsLoading,
    isError: clubsFailed,
  } = useClubSearch(debouncedClubSearch, { committeeId, leagueId });
  const clubOptions = (clubData?.items ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const { data: club } = useClub(clubId);
  const clubName =
    club?.name ?? clubOptions.find((c) => c.value === clubId)?.label;

  return (
    <ComboBox
      labels={{
        clear: tCommon("clearSelection"),
        clearSearch: tCommon("clearSearch"),
        loading: tCommon("loading"),
        empty: tCommon("empty"),
      }}
      label={tCommon("filters.clubs")}
      placeholder={tCommon("filters.allClubs")}
      options={clubOptions}
      value={clubId}
      // The id while the club loads, as the filter's chip does.
      selectedLabel={clubName ?? String(clubId)}
      onChange={onChange}
      onSearchChange={setClubSearch}
      isLoading={clubsLoading}
      // A failed search also produces an empty option list, so without this
      // the list reports a broken request as "no clubs match".
      error={clubsFailed ? tCommon("errors.fetchClubs") : undefined}
    />
  );
}
