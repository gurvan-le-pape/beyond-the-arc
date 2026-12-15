// apps/frontend/features/organizations/clubs/components/map/clubs-map/side-panel/ClubListEmptyState.tsx
"use client";

import { MapPinOff, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/shared/components/feedback/EmptyState";

interface ClubListEmptyStateProps {
  /** The active search query, if any: with one, the search found nothing;
   * without, there are no clubs at all (the list does not follow the map). */
  readonly query: string;
}

/** Empty state shown in the club list when there are no clubs to display. */
export function ClubListEmptyState({ query }: ClubListEmptyStateProps) {
  const t = useTranslations("clubs");
  const tCommon = useTranslations("common");

  return query ? (
    <EmptyState
      icon={<SearchX className="h-10 w-10" aria-hidden="true" />}
      title={t("map.noResults")}
      description={t("map.tryAnotherSearch")}
    />
  ) : (
    <EmptyState
      icon={<MapPinOff className="h-10 w-10" aria-hidden="true" />}
      title={tCommon("emptyState.clubs")}
    />
  );
}
