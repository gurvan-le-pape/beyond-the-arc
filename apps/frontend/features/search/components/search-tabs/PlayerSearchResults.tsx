// apps/frontend/features/search/components/search-tabs/PlayerSearchResults.tsx
"use client";

import { User } from "lucide-react";
import { useTranslations } from "next-intl";

import { usePlayers } from "@/features/players/api/usePlayers";
import { PlayerCard } from "@/features/players/components/list/PlayerCard";
import { PlayersFilters } from "@/features/players/components/list/PlayersFilters";
import {
  toPlayersApiFilters,
  usePlayersFilterState,
} from "@/features/players/hooks/usePlayersFilterState";

import { SearchResultsTab } from "./SearchResultsTab";

/** The search page's players tab. */
export function PlayerSearchResults() {
  const t = useTranslations("players");
  const tCommon = useTranslations("common");
  const tSearch = useTranslations("search");

  return (
    <SearchResultsTab
      state={usePlayersFilterState()}
      toApiFilters={toPlayersApiFilters}
      useList={usePlayers}
      Filters={PlayersFilters}
      renderItem={(player) => <PlayerCard key={player.id} player={player} />}
      icon={<User className="w-16 h-16" />}
      messages={{
        fetchError: tCommon("errors.fetchPlayers"),
        noResultsTitle: tCommon("emptyState.players"),
        noResultsDescription: t("tryAdjustingFilters"),
        prompt: tSearch("prompt.players"),
        itemLabel: (count) => t("itemLabel", { count }),
      }}
    />
  );
}
