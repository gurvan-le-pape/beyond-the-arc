// apps/frontend/features/players/components/detail/player-comparison/OpponentPicker.tsx
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { usePlayerSearch } from "@/features/players/api/usePlayers";
import { ComboBox } from "@/shared/components/primitives/ComboBox";
import type { Category } from "@/shared/constants/categories";
import type { Gender } from "@/shared/constants/genders";
import { useDebounce } from "@/shared/hooks/useDebounce";

import type { Player } from "../../../types/Player";
import { formatPlayerLabel } from "./formatPlayerLabel";

interface OpponentPickerProps {
  readonly excludeId: number;
  readonly gender: Gender;
  readonly category: Category;
  readonly selectedPlayer: Player | null;
  readonly onSelect: (player: Player) => void;
  readonly onClear: () => void;
}

/**
 * Autocomplete for picking the second player in a comparison.
 *
 * **The search is scoped, not global.** `gender` and `category` narrow it to
 * players who are actually comparable, and `excludeId` keeps the subject out of
 * their own comparison. All three are required for that reason — widening the
 * search means passing different values, never omitting them.
 *
 * **A failed search is reported in the list**, so what was typed stays, and
 * editing the text searches again. There is no separate retry button: reaching
 * one means leaving the field, and leaving it resets the text, which drops the
 * failed search anyway.
 */
export function OpponentPicker({
  excludeId,
  gender,
  category,
  selectedPlayer,
  onSelect,
  onClear,
}: OpponentPickerProps) {
  const tCommon = useTranslations("common");
  const tPlayers = useTranslations("players");

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search);
  const {
    data: results = [],
    isLoading,
    isError,
  } = usePlayerSearch(debouncedSearch, {
    excludeId,
    gender,
    category,
  });

  const selectedClub = selectedPlayer?.team.club.name;

  return (
    <ComboBox
      labels={{
        clear: tCommon("clearSelection"),
        clearSearch: tCommon("clearSearch"),
        loading: tCommon("loading"),
        empty: tCommon("empty"),
        typeToSearch: tCommon("typeToSearch"),
      }}
      label={tPlayers("playerDetail.compareSearchLabel")}
      hideLabel
      browsable={false}
      placeholder={tPlayers("playerDetail.compareSearch")}
      options={results.map((player) => ({
        value: player.id,
        label: formatPlayerLabel(player),
        description: player.team.club.name,
      }))}
      value={selectedPlayer?.id}
      selectedLabel={
        selectedPlayer
          ? [formatPlayerLabel(selectedPlayer), selectedClub]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      onChange={(id) => {
        if (id === undefined) return onClear();
        // Picked from the results on show, so it is among them.
        const picked = results.find((player) => player.id === id);
        if (picked) onSelect(picked);
      }}
      onSearchChange={setSearch}
      isLoading={isLoading}
      error={isError ? tCommon("errors.fetchPlayers") : undefined}
    />
  );
}
