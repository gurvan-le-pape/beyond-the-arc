// apps/frontend/features/organizations/clubs/components/map/clubs-map/zoom-layers/layerSources.spec.ts
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { describe, expect, it } from "vitest";

import type { BoundaryProperties } from "@/features/geography/types/GeoJson";

import type { ClubBasic } from "../../../../types/ClubBasic";
import { clubsToGeoJSON, generateLabelFeatures } from "./layerSources";

/** No club playing now. */
const NONE_LIVE: ReadonlySet<number> = new Set();

function club(
  id: number,
  latitude: number | null,
  longitude: number | null,
): ClubBasic {
  return {
    id,
    name: `Club ${id}`,
    city: null,
    zipCode: null,
    latitude,
    longitude,
    committeeId: 1,
    leagueId: 1,
  };
}

// A square boundary from (west, south) to (east, north), in degrees.
function square(
  code: string,
  nom: string,
  [west, south, east, north]: [number, number, number, number],
): Feature<Polygon | MultiPolygon, BoundaryProperties> {
  return {
    type: "Feature",
    properties: { code, nom },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
          [west, south],
        ],
      ],
    },
  };
}

describe("clubsToGeoJSON", () => {
  it("marks the clubs playing now, and only those", () => {
    const pins = clubsToGeoJSON(
      [club(1, 44.84, 0.5), club(2, 48.85, 2.35), club(3, 43.6, 1.44)],
      new Set([2, 99]),
    ).features;

    expect(pins.map((pin) => [pin.properties.id, pin.properties.live])).toEqual(
      [
        [1, false],
        [2, true],
        [3, false],
      ],
    );
  });

  it("places a club at longitude then latitude, GeoJSON's order", () => {
    const [pin] = clubsToGeoJSON([club(7, 48.85, 2.35)], NONE_LIVE).features;

    expect(pin?.geometry.coordinates).toEqual([2.35, 48.85]);
    expect(pin?.properties).toEqual({ id: 7, name: "Club 7", live: false });
  });

  it("keeps a club on the Greenwich meridian or the equator", () => {
    const pins = clubsToGeoJSON(
      [club(1, 44.84, 0), club(2, 0, 3)],
      NONE_LIVE,
    ).features;

    expect(pins.map((pin) => pin.properties.id)).toEqual([1, 2]);
  });

  it("leaves out a club missing either coordinate", () => {
    const pins = clubsToGeoJSON(
      [club(1, null, 2.35), club(2, 48.85, null), club(3, 48.85, 2.35)],
      NONE_LIVE,
    ).features;

    expect(pins.map((pin) => pin.properties.id)).toEqual([3]);
  });
});

describe("generateLabelFeatures", () => {
  const counts: Record<string, number> = { "11": 120, "24": 0, "75": 40 };
  const countOf = ({ code }: BoundaryProperties) => counts[code] ?? 0;

  it("puts each count at its boundary's centre and skips a boundary with no clubs", () => {
    const labels = generateLabelFeatures(
      [
        square("11", "Île-de-France", [2, 48, 4, 50]),
        square("24", "Centre-Val de Loire", [0, 46, 2, 48]),
      ],
      countOf,
    ).features;

    expect(labels).toEqual([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [3, 49] },
        properties: { name: "Île-de-France", clubCount: 120 },
      },
    ]);
  });

  it("names a boundary by its code when it has no name", () => {
    const [label] = generateLabelFeatures(
      [square("75", "", [2, 48, 3, 49])],
      countOf,
    ).features;

    expect(label?.properties).toEqual({ name: "75", clubCount: 40 });
  });
});
