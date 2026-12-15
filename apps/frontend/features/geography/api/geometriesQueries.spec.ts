// apps/frontend/features/geography/api/geometriesQueries.spec.ts
import { readFileSync } from "node:fs";
import path from "node:path";

import type { QueryFunctionContext } from "@tanstack/react-query";
import type { Position } from "geojson";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GeoJsonData } from "@/features/geography/types/GeoJson";

import { geometriesQueries } from "./geometriesQueries";

// The boundary files the map really loads.
function asset(name: string): GeoJsonData {
  return JSON.parse(
    readFileSync(path.join(__dirname, "../../../public/geojson", name), "utf8"),
  ) as GeoJsonData;
}

// Every position swapped to [lat, lng], as a file re-exported in the wrong order.
function transposed(data: GeoJsonData): GeoJsonData {
  const swap = (node: unknown): unknown => {
    const [first, second] = node as unknown[];
    return Array.isArray(first)
      ? (node as unknown[]).map(swap)
      : ([second, first] as Position);
  };
  return {
    ...data,
    features: data.features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: swap(feature.geometry.coordinates),
      } as typeof feature.geometry,
    })),
  };
}

// The same file with its first MultiPolygon boundary moved to the front.
function multiPolygonFirst(data: GeoJsonData): GeoJsonData {
  const index = data.features.findIndex(
    (feature) => feature.geometry.type === "MultiPolygon",
  );
  const features = [...data.features];
  const [multi] = features.splice(index, 1);
  return { ...data, features: multi ? [multi, ...features] : features };
}

// Serves `data` for any URL, as the static asset would be.
function serve(data: GeoJsonData) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(data)),
  );
}

function load(query: "regions" | "departments") {
  return geometriesQueries[query]().queryFn({
    signal: new AbortController().signal,
  } as QueryFunctionContext);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each([
  ["regions", "regions.json"],
  ["departments", "departments.json"],
] as const)("geometriesQueries.%s", (query, file) => {
  const shipped = asset(file);

  it("accepts the shipped file", async () => {
    serve(shipped);
    await expect(load(query)).resolves.toEqual(shipped);
  });

  it("rejects the file transposed to [lat, lng]", async () => {
    serve(transposed(shipped));
    await expect(load(query)).rejects.toThrow(file);
  });

  it("checks a MultiPolygon boundary as deep as a Polygon", async () => {
    serve(multiPolygonFirst(shipped));
    await expect(load(query)).resolves.toBeDefined();

    serve(transposed(multiPolygonFirst(shipped)));
    await expect(load(query)).rejects.toThrow(file);
  });
});
