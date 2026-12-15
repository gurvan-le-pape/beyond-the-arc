// apps/frontend/features/organizations/clubs/components/map/clubs-map/useClubSelection.spec.tsx
import { act, renderHook, waitFor } from "@testing-library/react";
import type { GeoJSONSource } from "maplibre-gl";
import type { MapLayerMouseEvent } from "react-map-gl/maplibre";
import { describe, expect, it, vi } from "vitest";

import type { ClubBasic } from "../../../types/ClubBasic";
import { useClubSelection } from "./useClubSelection";

// Two clubs geocoded to Épinal's centre, one in Golbey, one in Nancy.
const EPINAL_A = club(1, 6.45, 48.17);
const EPINAL_B = club(2, 6.45, 48.17);
const GOLBEY = club(3, 6.43, 48.2);
const NANCY = club(4, 6.18, 48.69);
const CLUBS = [EPINAL_A, EPINAL_B, GOLBEY, NANCY];

function club(id: number, longitude: number | null, latitude: number | null) {
  return { id, name: `Club ${id}`, longitude, latitude } as ClubBasic;
}

function setup(clubs: ClubBasic[], displayClubs = clubs) {
  const moveTo = vi.fn();
  const { result } = renderHook(() =>
    useClubSelection({ clubs, displayClubs, moveTo }),
  );
  return { result, moveTo };
}

// A click as MapLibre reports it: the feature under the pointer, at
// tile-quantised coordinates, and the map that owns the clubs source.
function mapClick(
  properties: Record<string, unknown>,
  source?: Partial<GeoJSONSource>,
) {
  return {
    features: [
      {
        source: "clubs",
        geometry: { type: "Point", coordinates: [6.4501, 48.1699] },
        properties,
      },
    ],
    target: { getSource: () => source },
  } as unknown as MapLayerMouseEvent;
}

// A cluster of the given clubs, which MapLibre would split at zoom 9.
function cluster(members: ClubBasic[]) {
  const source = {
    getClusterLeaves: vi.fn(() =>
      Promise.resolve(members.map((c) => ({ properties: { id: c.id } }))),
    ),
    getClusterExpansionZoom: vi.fn(() => Promise.resolve(9)),
  } as unknown as Partial<GeoJSONSource>;
  return mapClick(
    { cluster: true, cluster_id: 7, point_count: members.length },
    source,
  );
}

describe("useClubSelection", () => {
  it("selects a club on the Greenwich meridian from the list", () => {
    const meridian = club(1, 0, 47.2);
    const { result, moveTo } = setup([meridian]);

    act(() => result.current.selectFromList(meridian));

    expect(moveTo).toHaveBeenCalledWith({
      longitude: 0,
      latitude: 47.2,
      zoom: 12,
    });
    expect(result.current.selectedClubs).toEqual([meridian]);
  });

  it("ignores a club with no coordinates", () => {
    const nowhere = club(2, null, null);
    const { result, moveTo } = setup([nowhere]);

    act(() => result.current.selectFromList(nowhere));

    expect(moveTo).not.toHaveBeenCalled();
    expect(result.current.selectedClubs).toEqual([]);
  });

  it("opens every club on the map at a clicked club's point", () => {
    const { result, moveTo } = setup(CLUBS);

    act(() => result.current.onMapClick(mapClick({ id: EPINAL_B.id })));

    expect(result.current.selectedClubs).toEqual([EPINAL_A, EPINAL_B]);
    expect(moveTo).not.toHaveBeenCalled();
  });

  it("leaves out a club at that point the search has hidden", () => {
    const { result } = setup(CLUBS, [EPINAL_B, GOLBEY, NANCY]);

    act(() => result.current.onMapClick(mapClick({ id: EPINAL_B.id })));

    expect(result.current.selectedClubs).toEqual([EPINAL_B]);
  });

  it("opens a cluster whose clubs all share one point", async () => {
    const { result, moveTo } = setup(CLUBS);

    act(() => result.current.onMapClick(cluster([EPINAL_A, EPINAL_B])));

    await waitFor(() =>
      expect(result.current.selectedClubs).toEqual([EPINAL_A, EPINAL_B]),
    );
    expect(moveTo).not.toHaveBeenCalled();
  });

  it("zooms into a cluster spread over several points", async () => {
    const { result, moveTo } = setup(CLUBS);

    act(() => result.current.onMapClick(cluster([EPINAL_A, GOLBEY])));

    await waitFor(() =>
      expect(moveTo).toHaveBeenCalledWith({
        longitude: 6.4501,
        latitude: 48.1699,
        zoom: 9.5,
      }),
    );
    expect(result.current.selectedClubs).toEqual([]);
  });
});
