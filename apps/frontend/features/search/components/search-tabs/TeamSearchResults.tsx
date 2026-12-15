// apps/frontend/features/search/components/search-tabs/TeamSearchResults.tsx
"use client";

import { Users } from "lucide-react";
import { useTranslations } from "next-intl";

import { useTeams } from "@/features/teams/api/useTeams";
import { TeamCard } from "@/features/teams/components/list/TeamCard";
import { TeamsFilters } from "@/features/teams/components/list/TeamsFilters";
import {
  toTeamsApiFilters,
  useTeamsFilterState,
} from "@/features/teams/hooks/useTeamsFilterState";

import { SearchResultsTab } from "./SearchResultsTab";

/** The search page's teams tab. */
export function TeamSearchResults() {
  const t = useTranslations("teams");
  const tCommon = useTranslations("common");
  const tSearch = useTranslations("search");

  return (
    <SearchResultsTab
      state={useTeamsFilterState()}
      toApiFilters={toTeamsApiFilters}
      useList={useTeams}
      Filters={TeamsFilters}
      renderItem={(team) => <TeamCard key={team.id} team={team} />}
      icon={<Users className="w-16 h-16" />}
      messages={{
        fetchError: tCommon("errors.fetchTeams"),
        noResultsTitle: tCommon("emptyState.teams"),
        noResultsDescription: t("tryAdjustingFilters"),
        prompt: tSearch("prompt.teams"),
        itemLabel: (count) => t("itemLabel", { count }),
      }}
    />
  );
}
