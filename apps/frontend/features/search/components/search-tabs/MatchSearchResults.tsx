// apps/frontend/features/search/components/search-tabs/MatchSearchResults.tsx
"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { useMatches } from "@/features/matches/api/useMatches";
import { MatchesFilters } from "@/features/matches/components/list/matches-filters";
import { MatchesCard } from "@/features/matches/components/list/MatchesCard";
import {
  toMatchesApiFilters,
  useMatchesFilterState,
} from "@/features/matches/hooks/useMatchesFilterState";

import { SearchResultsTab } from "./SearchResultsTab";

/** The search page's matches tab. */
export function MatchSearchResults() {
  const t = useTranslations("matches");
  const tCommon = useTranslations("common");
  const tSearch = useTranslations("search");

  return (
    <SearchResultsTab
      state={useMatchesFilterState()}
      toApiFilters={toMatchesApiFilters}
      useList={useMatches}
      Filters={MatchesFilters}
      renderItem={(match) => <MatchesCard key={match.id} match={match} />}
      icon={<Search className="w-16 h-16" />}
      messages={{
        fetchError: tCommon("errors.fetchMatches"),
        noResultsTitle: t("noResults"),
        noResultsDescription: t("tryAdjustingFilters"),
        prompt: tSearch("prompt.matches"),
        itemLabel: (count) => t("itemLabel", { count }),
      }}
    />
  );
}
