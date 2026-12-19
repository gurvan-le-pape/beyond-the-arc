// apps/frontend/features/organizations/clubs/components/map/clubs-map/zoom-layers/index.tsx
import { useMemo } from "react";

import type { ClubBasic } from "../../../../types/ClubBasic";
import { ZOOM_THRESHOLDS } from "../mapConstants";
import type { MapColours } from "../useMapColours";
import type { UseMapDataReturn } from "../useMapData";
import { AreaLayer } from "./AreaLayer";
import { ClubsLayer } from "./ClubsLayer";
import { clubsToGeoJSON } from "./layerSources";
import { useAreaLabels } from "./useAreaLabels";

interface ZoomLayersProps {
  /** The map's current zoom, which picks the layer. */
  readonly zoom: number;
  /** The areas with their club counts, and their boundaries. */
  readonly data: Pick<
    UseMapDataReturn,
    "regions" | "departments" | "regionsGeoJson" | "departmentsGeoJson"
  >;
  /** The clubs the search leaves on the map. */
  readonly displayClubs: ClubBasic[];
  readonly live: {
    /** The clubs playing now, drawn in the live red. */
    readonly clubIds: ReadonlySet<number>;
    /**
     * Only the clubs playing now are on the map, as points at every zoom: the
     * areas' club counts would count every club.
     */
    readonly isLiveOnly: boolean;
  };
  /** The theme's colours; null until they have been read off the document. */
  readonly colours: MapColours | null;
}

/**
 * The one data layer the zoom calls for: the regions with their club counts
 * below the department threshold, the departments with theirs up to the club
 * threshold, the clustered clubs above it, or the clubs at every zoom when
 * only those playing now are shown. Nothing until the theme's colours are
 * known, and an area layer waits for its boundaries to load.
 */
export function ZoomLayers({
  zoom,
  data,
  displayClubs,
  live,
  colours,
}: ZoomLayersProps) {
  const { clubIds: liveClubIds, isLiveOnly } = live;
  const showRegions = !isLiveOnly && zoom < ZOOM_THRESHOLDS.DEPARTMENTS;
  const showDepartments =
    !isLiveOnly &&
    zoom >= ZOOM_THRESHOLDS.DEPARTMENTS &&
    zoom < ZOOM_THRESHOLDS.CLUBS;
  const showClubs = isLiveOnly || zoom >= ZOOM_THRESHOLDS.CLUBS;

  const { regionsGeoJson, departmentsGeoJson } = data;
  const { regionLabels, departmentLabels } = useAreaLabels({
    ...data,
    showRegions,
    showDepartments,
  });

  const clubPoints = useMemo(
    () => (showClubs ? clubsToGeoJSON(displayClubs, liveClubIds) : null),
    [displayClubs, showClubs, liveClubIds],
  );

  if (!colours) return null;

  return (
    <>
      {showRegions && regionsGeoJson && (
        <AreaLayer
          kind="regions"
          geoJson={regionsGeoJson}
          labels={regionLabels}
          colours={colours}
        />
      )}

      {showDepartments && departmentsGeoJson && (
        <AreaLayer
          kind="departments"
          geoJson={departmentsGeoJson}
          labels={departmentLabels}
          colours={colours}
        />
      )}

      {clubPoints && <ClubsLayer geoJson={clubPoints} colours={colours} />}
    </>
  );
}
