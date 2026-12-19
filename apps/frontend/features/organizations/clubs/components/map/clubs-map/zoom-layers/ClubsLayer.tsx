// apps/frontend/features/organizations/clubs/components/map/clubs-map/zoom-layers/ClubsLayer.tsx
"use client";

import type { FeatureCollection } from "geojson";
import { Layer, Source } from "react-map-gl/maplibre";

import { CLUB_MARKER } from "../mapConstants";
import type { MapColours } from "../useMapColours";
import { CLUSTER_CONFIG, CLUSTER_THRESHOLDS } from "./layerStyle";

interface ClubsLayerProps {
  readonly geoJson: FeatureCollection;
  readonly colours: MapColours;
}

/**
 * The club points, clustered by MapLibre rather than by React.
 *
 * Clustering, colour steps and radii are declared as **MapLibre paint
 * expressions** and evaluated on the GPU — one `Source` for thousands of clubs
 * instead of a marker component each, which is what keeps panning smooth.
 *
 * A club playing now (`live` on its point) is drawn in the live red, and a
 * cluster holding one gets a ring of it.
 *
 * `geoJson` must keep a stable identity between renders; a fresh object forces
 * MapLibre to re-diff the whole source.
 */
export function ClubsLayer({ geoJson, colours }: ClubsLayerProps) {
  return (
    <Source
      id="clubs"
      type="geojson"
      data={geoJson}
      cluster={true}
      clusterMaxZoom={CLUSTER_CONFIG.MAX_ZOOM}
      clusterRadius={CLUSTER_CONFIG.RADIUS}
      // Each cluster counts the clubs in it playing now.
      clusterProperties={{
        live: ["+", ["case", ["get", "live"], 1, 0]],
      }}
    >
      <Layer
        id="clusters"
        type="circle"
        filter={["has", "point_count"]}
        paint={{
          "circle-color": colours.clubs.fill,
          "circle-radius": [
            "step",
            ["get", "point_count"],
            CLUB_MARKER.CLUSTER_SIZES[0],
            CLUSTER_THRESHOLDS[0],
            CLUB_MARKER.CLUSTER_SIZES[1],
            CLUSTER_THRESHOLDS[1],
            CLUB_MARKER.CLUSTER_SIZES[2],
          ],
          // A ring of the live red around a cluster holding a club playing now.
          "circle-stroke-width": ["case", [">", ["get", "live"], 0], 3, 2],
          "circle-stroke-color": [
            "case",
            [">", ["get", "live"], 0],
            colours.live,
            colours.labelBackground,
          ],
        }}
      />

      <Layer
        id="cluster-count"
        type="symbol"
        filter={["has", "point_count"]}
        layout={{
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-size": 12,
        }}
        paint={{
          "text-color": colours.clubs.text,
        }}
      />

      <Layer
        id="clubs-point"
        type="circle"
        filter={["!", ["has", "point_count"]]}
        paint={{
          "circle-radius": CLUB_MARKER.POINT_RADIUS,
          "circle-color": [
            "case",
            ["get", "live"],
            colours.live,
            colours.clubs.fill,
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": colours.labelBackground,
        }}
      />
    </Source>
  );
}
