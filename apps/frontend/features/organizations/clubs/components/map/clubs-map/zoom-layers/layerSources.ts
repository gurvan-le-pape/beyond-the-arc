// apps/frontend/features/organizations/clubs/components/map/clubs-map/zoom-layers/layerSources.ts
import centroid from "@turf/centroid";
import type { FeatureCollection, Point } from "geojson";

import type {
  BoundaryProperties,
  GeoJsonData,
} from "@/features/geography/types/GeoJson";
import { logger } from "@/shared/utils/logger";

import type { ClubBasic } from "../../../../types/ClubBasic";

/**
 * One point per boundary with clubs in it, at the boundary's centroid,
 * carrying the count the layer prints there. Boundaries with no clubs get no
 * point, so no "0" is drawn.
 *
 * @param features - the region or department boundaries
 * @param getClubCount - the club count for one boundary
 * @returns the label points, as a source for a symbol layer
 */
export function generateLabelFeatures(
  features: GeoJsonData["features"],
  getClubCount: (properties: BoundaryProperties) => number,
): FeatureCollection<Point, { name: string; clubCount: number }> {
  return {
    type: "FeatureCollection",
    features: features.flatMap((feature) => {
      const clubCount = getClubCount(feature.properties);
      if (clubCount === 0) return [];

      try {
        const center = centroid(feature);
        return [
          {
            type: "Feature" as const,
            geometry: center.geometry,
            properties: {
              name: feature.properties.nom || feature.properties.code,
              clubCount,
            },
          },
        ];
      } catch (error) {
        logger.warn("Failed to calculate centroid for feature:", error);
        return [];
      }
    }),
  };
}

/**
 * The clubs as GeoJSON points for the clustered clubs source. Clubs without
 * coordinates are left out.
 *
 * @param clubs - the clubs to place
 * @param liveClubIds - the clubs playing now, drawn as live
 * @returns one point per located club, carrying its id, name and whether it is playing now
 */
export function clubsToGeoJSON(
  clubs: ClubBasic[],
  liveClubIds: ReadonlySet<number>,
): FeatureCollection<Point, { id: number; name: string; live: boolean }> {
  return {
    type: "FeatureCollection",
    features: clubs
      // Explicitly null-checked rather than truthy: coordinates arrive as JSON
      // numbers, so `0` is falsy, and the Greenwich meridian runs through
      // France: a truthy check would silently drop a club geocoded onto it.
      .filter(
        (c): c is ClubBasic & { latitude: number; longitude: number } =>
          c.latitude !== null && c.longitude !== null,
      )
      .map((c) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          // [lng, lat] — GeoJSON's order, which is the reverse of how
          // coordinates are spoken and of `ClubBasic`'s own field order.
          coordinates: [c.longitude, c.latitude],
        },
        properties: {
          id: c.id,
          name: c.name,
          live: liveClubIds.has(c.id),
        },
      })),
  };
}
