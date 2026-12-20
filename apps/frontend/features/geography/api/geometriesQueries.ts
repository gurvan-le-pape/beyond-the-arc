// apps/frontend/features/geography/api/geometriesQueries.ts
import type { QueryFunctionContext } from "@tanstack/react-query";

import type { GeoJsonData } from "@/features/geography/types/GeoJson";
import { CACHE_TIERS } from "@/shared/constants/cacheTiers";

import { geometriesKeys } from "./geometriesKeys";
import { safeFetch } from "./safeFetch";

/**
 * Metropolitan France, with generous margins. Corsica reaches ~9.6°E and
 * Dunkerque ~51.1°N; the box below clears both.
 */
const FRANCE_LNG_RANGE = [-5.5, 10] as const;
const FRANCE_LAT_RANGE = [41, 51.5] as const;

/**
 * Assert that a GeoJSON asset is in `[lng, lat]` order, and reject it if not.
 *
 * `GeoJsonData` types each coordinate as a bare `number[]`, so nothing else in
 * the app can tell a correct file from a transposed one, and `@turf/centroid`
 * consumes the coordinates raw. A transposed file does not throw anywhere; it
 * draws France somewhere off the coast of Somalia.
 *
 * The check is one coordinate pair, deliberately: the realistic failure is a
 * whole file re-exported in the wrong order, not one corrupt vertex, and a walk
 * over every vertex on each load would cost more than it catches.
 *
 * The bounding box is what makes the single sample decisive. In `[lng, lat]`
 * a French coordinate is roughly `[2.6, 49.1]`; transposed it becomes
 * `[49.1, 2.6]`, and 49.1 is far outside the longitude range France occupies.
 * The two ranges do not overlap, so the order is recoverable from one point.
 *
 * @param data - the parsed GeoJSON asset
 * @param source - the asset's name, for the error message when the check fails
 * @returns the data unchanged when the order is right; throws otherwise, so a transposed file never reaches the map
 */
function assertLngLatOrder(data: GeoJsonData, source: string): GeoJsonData {
  // `data` is parsed JSON cast to GeoJsonData; this runs before anything
  // trusts the cast, so it does not trust it either.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  const feature = data.features?.[0];
  if (!feature) return data;

  // Walk into the first ring of whatever geometry this is — Polygon nests one
  // level deeper than LineString, MultiPolygon one deeper still.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- same cast as above
  let node: unknown = feature.geometry?.coordinates;
  while (Array.isArray(node) && Array.isArray(node[0])) node = node[0];

  if (!Array.isArray(node) || node.length < 2) return data;
  const [lng, lat] = node as [number, number];

  const inLng = lng >= FRANCE_LNG_RANGE[0] && lng <= FRANCE_LNG_RANGE[1];
  const inLat = lat >= FRANCE_LAT_RANGE[0] && lat <= FRANCE_LAT_RANGE[1];

  if (!inLng || !inLat) {
    throw new Error(
      `${source}: first coordinate [${lng}, ${lat}] is outside metropolitan France. ` +
        `GeoJSON is [lng, lat] — a transposed file lands here.`,
    );
  }

  return data;
}

/**
 * Query options for every geometries request: key, fetcher and cache policy in
 * one object, spread by the hooks in `useGeometries.ts`, so call sites cannot
 * disagree on any of the three. The pattern is described in
 * `docs/frontend.md`.
 */
export const geometriesQueries = {
  /**
   * Query options for fetching GeoJSON boundaries for all French regions.
   *
   * @example
   * useQuery(geometriesQueries.regions())
   *
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  regions: () => ({
    queryKey: geometriesKeys.regions(),
    queryFn: ({ signal }: QueryFunctionContext) =>
      safeFetch<GeoJsonData>("/geojson/regions.json", signal).then((d) =>
        assertLngLatOrder(d, "regions.json"),
      ),
    ...CACHE_TIERS.geometry,
  }),

  /**
   * Query options for fetching GeoJSON boundaries for all French départements.
   *
   * @example
   * useQuery(geometriesQueries.departments())
   *
   * @returns query options to spread into `useQuery` — key, fetcher and cache policy together
   */
  departments: () => ({
    queryKey: geometriesKeys.departments(),
    queryFn: ({ signal }: QueryFunctionContext) =>
      safeFetch<GeoJsonData>("/geojson/departments.json", signal).then((d) =>
        assertLngLatOrder(d, "departments.json"),
      ),
    ...CACHE_TIERS.geometry,
  }),
} as const;
