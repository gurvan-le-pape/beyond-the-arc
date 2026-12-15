// apps/frontend/features/competitions/championships/components/list/championships-overview/index.tsx
"use client";

import { useTranslations } from "next-intl";

import { useChampionshipsFilterState } from "@/features/competitions/championships/hooks/useChampionshipsFilterState";
import { useMapHighlight } from "@/features/organizations/hooks/useMapHighlight";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";
import { LoadingBlock } from "@/shared/components/feedback/LoadingBlock";
import { MapListLayout } from "@/shared/components/layout/MapListLayout";

import { LEVEL_TAB_CONFIG } from "./levelTabConfig";
import { OrganiserChampionships } from "./OrganiserChampionships";
import { OrganiserMap } from "./OrganiserMap";
import { OrganiserPicker } from "./OrganiserPicker";
import { type OrganiserLevel, useOrganisers } from "./useOrganisers";

interface ChampionshipsOverviewProps {
  readonly level: OrganiserLevel;
}

/**
 * One level's championships, reached through who organises them: pick a
 * league (regional) or a committee (departmental) on the map or in the list,
 * and its championships open as a category × gender matrix.
 *
 * The choice lives in the query string (`league` or `committee`), so it
 * survives a reload and can be linked to. The map is a pointer shortcut,
 * hidden below lg; the list is the accessible path and the phone's.
 */
export function ChampionshipsOverview({ level }: ChampionshipsOverviewProps) {
  const tCommon = useTranslations("common");
  const config = LEVEL_TAB_CONFIG[level];
  const {
    highlighted: hovered,
    setHighlighted: setHovered,
    rowProps,
  } = useMapHighlight();
  const { filters, set } = useChampionshipsFilterState();
  const { organisers, isLoading, error, retry } = useOrganisers(level);

  const selectedId = filters[config.param];
  const selected = organisers.find((o) => o.id === selectedId);
  const select = (id: number | undefined) => {
    setHovered(null);
    set({ [config.param]: id });
  };
  const hrefFor = (id: number) =>
    `/championships?tab=${level}&${config.param}=${id}`;

  return (
    <MapListLayout
      hideMapBelowLg
      map={
        <OrganiserMap
          level={level}
          organisers={organisers}
          selected={selected}
          hovered={hovered}
          onHover={setHovered}
          hrefFor={hrefFor}
          onSelect={select}
        />
      }
    >
      <div className="space-y-4">
        {error && (
          <ErrorMessage message={tCommon(config.fetchError)} onRetry={retry} />
        )}
        {selectedId === undefined && isLoading && <LoadingBlock />}
        {selectedId === undefined && !isLoading && (
          <OrganiserPicker
            level={level}
            organisers={organisers}
            highlighted={hovered}
            onHighlight={setHovered}
            rowProps={rowProps}
            hrefFor={hrefFor}
            onSelect={select}
          />
        )}
        {selectedId !== undefined && (
          <OrganiserChampionships
            key={selectedId}
            level={level}
            id={selectedId}
            organiser={selected}
            onBack={() => select(undefined)}
          />
        )}
      </div>
    </MapListLayout>
  );
}
