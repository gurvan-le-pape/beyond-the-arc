// apps/frontend/features/organizations/clubs/components/map/clubs-map/MapLibreClubsMap.tsx
"use client";

import "@/styles/map.css";
import "maplibre-gl/dist/maplibre-gl.css";

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { AttributionControl, Map as MapGL } from "react-map-gl/maplibre";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";
import { ErrorMessage } from "@/shared/components/feedback/ErrorMessage";

import type { ClubBasic } from "../../../types/ClubBasic";
import { basemapStyle } from "./basemap";
import { ClubsPopup } from "./clubs-popup";
import { ZOOM_THRESHOLDS } from "./mapConstants";
import { SidePanel } from "./side-panel";
import { useClubSelection } from "./useClubSelection";
import { useLiveClubFilter } from "./useLiveClubFilter";
import { useMapColours } from "./useMapColours";
import { useMapData } from "./useMapData";
import { useSearch } from "./useSearch";
import { ZoomLayers } from "./zoom-layers";

// MapLibre 6 ships its worker as a separate module and no longer finds it on
// its own: without this the basemap still draws, but every GeoJSON source —
// regions, departments, clubs — is parsed in the worker and silently never
// appears. `new URL(…, import.meta.url)` is the form the bundler recognises
// and emits as an asset with a hashed URL.
const MAPLIBRE_WORKER_URL = new URL(
  "maplibre-gl/dist/maplibre-gl-worker.mjs",
  import.meta.url,
).toString();

// Initial map view centered on France
const INITIAL_VIEW = {
  longitude: 2.5,
  latitude: 46.8,
  zoom: 5.8,
};

interface MapLibreClubsMapProps {
  readonly initialRegions: League[];
  readonly initialDepartments: Committee[];
  readonly initialClubs: ClubBasic[];
}

/**
 * The clubs map: regions, then departments, then clubs as the zoom grows, the
 * clubs clustered; a side panel to search them by name; a popup for the club
 * or clubs under a click.
 */
export function MapLibreClubsMap({
  initialRegions,
  initialDepartments,
  initialClubs,
}: MapLibreClubsMapProps) {
  const t = useTranslations("clubs");
  const [viewState, setViewState] = useState(INITIAL_VIEW);

  const data = useMapData(initialRegions, initialDepartments, initialClubs);
  const { departments, clubs, error, retry } = data;

  const { live, shownClubs, liveFilter } = useLiveClubFilter(clubs);
  const showClubs = live.isLiveOnly || viewState.zoom >= ZOOM_THRESHOLDS.CLUBS;

  const search = useSearch(shownClubs);
  const displayClubs = search.results;

  const moveTo = useCallback(
    (target: { longitude: number; latitude: number; zoom: number }) =>
      setViewState((prev) => ({ ...prev, ...target })),
    [],
  );
  const { selectedClubs, clearSelection, selectFromList, onMapClick } =
    useClubSelection({ clubs, displayClubs, moveTo });

  const colours = useMapColours();
  const basemapTheme = colours?.theme ?? "light";
  const mapStyle = useMemo(() => basemapStyle(basemapTheme), [basemapTheme]);

  if (error) {
    return (
      <div className="absolute inset-0 flex items-center justify-center surface-subtle">
        <ErrorMessage
          message={t(error)}
          onRetry={retry}
          className="text-center"
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0">
      <MapGL
        {...viewState}
        onMove={(e) => setViewState(e.viewState)}
        mapStyle={mapStyle}
        workerUrl={MAPLIBRE_WORKER_URL}
        // MapLibre labels its own canvas `role="region"` with the untranslated
        // string "Map"; `locale` patches that table, so the region is named for
        // what it shows and is named in the reader's language.
        locale={{ "Map.Title": t("map.mapAriaLabel") }}
        attributionControl={false}
        interactiveLayerIds={showClubs ? ["clubs-point", "clusters"] : []}
        onClick={onMapClick}
        style={{ width: "100%", height: "100%" }}
      >
        {/*
         * The credit OpenStreetMap's licence asks for. Bottom left, because the
         * side panel covers MapLibre's default corner; never compact, because
         * that form folds away as soon as the map is dragged.
         */}
        <AttributionControl
          position="bottom-left"
          compact={false}
          customAttribution={`<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${t("map.attribution")}</a>`}
        />

        <ZoomLayers
          zoom={viewState.zoom}
          data={data}
          displayClubs={displayClubs}
          live={live}
          colours={colours}
        />

        <ClubsPopup
          clubs={selectedClubs}
          departments={departments}
          onClose={clearSelection}
        />
      </MapGL>

      <SidePanel
        clubs={displayClubs}
        onClubClick={selectFromList}
        query={search.query}
        onQueryChange={search.setQuery}
        onClearSearch={search.clearSearch}
        liveFilter={liveFilter}
      />
    </div>
  );
}
