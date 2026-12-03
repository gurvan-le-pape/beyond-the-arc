// src/frontend/features/organizations/clubs/components/map/clubs-map/zoom-layers/AreaLayer.tsx
"use client";

import type { FeatureCollection } from "geojson";
import { Layer, Source } from "react-map-gl/maplibre";

import type { MapColours } from "../useMapColours";
import { AREA_STYLE } from "./layerStyle";

interface AreaLayerProps {
  /** Which boundaries these are, which picks their ids, sizes and colours. */
  readonly kind: "regions" | "departments";
  readonly geoJson: FeatureCollection;
  readonly labels: FeatureCollection | null;
  readonly colours: MapColours;
}

/**
 * The region or department polygons and their club counts.
 *
 * The regions show at low zoom and the departments replace them as you zoom
 * in, so the two are never drawn together. `labels` carries the centroids the
 * counts are anchored to, computed once outside the render.
 */
export function AreaLayer({ kind, geoJson, labels, colours }: AreaLayerProps) {
  const area = colours[kind];
  const style = AREA_STYLE[kind];
  return (
    <>
      <Source id={kind} type="geojson" data={geoJson}>
        <Layer
          id={`${kind}-fill`}
          type="fill"
          paint={{
            "fill-color": area.fill,
            "fill-opacity": style.FILL_OPACITY,
          }}
        />
        <Layer
          id={`${kind}-outline`}
          type="line"
          paint={{
            "line-color": area.border,
            "line-width": style.BORDER_WIDTH,
          }}
        />
      </Source>

      {labels && labels.features.length > 0 && (
        <Source id={style.LABELS_ID} type="geojson" data={labels}>
          <Layer
            id={`${style.LABELS_ID}-circle`}
            type="circle"
            paint={{
              "circle-radius": style.LABEL_CIRCLE_RADIUS,
              "circle-color": colours.labelBackground,
              "circle-stroke-width": 2,
              "circle-stroke-color": area.border,
              "circle-opacity": 0.9,
            }}
          />
          <Layer
            id={`${style.LABELS_ID}-text`}
            type="symbol"
            layout={{
              "text-field": ["get", "clubCount"],
              "text-size": style.LABEL_TEXT_SIZE,
              "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
            }}
            paint={{
              "text-color": area.label,
            }}
          />
        </Source>
      )}
    </>
  );
}
