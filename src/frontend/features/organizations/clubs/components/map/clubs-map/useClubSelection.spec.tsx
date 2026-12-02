// src/frontend/features/organizations/clubs/components/map/clubs-map/useClubSelection.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ClubBasic } from "../../../types/ClubBasic";
import { useClubSelection } from "./useClubSelection";

function club(id: number, longitude: number | null, latitude: number | null) {
  return { id, name: `Club ${id}`, longitude, latitude } as ClubBasic;
}

function setup(clubs: ClubBasic[]) {
  const moveTo = vi.fn();
  const { result } = renderHook(() =>
    useClubSelection({ clubs, displayClubs: clubs, moveTo }),
  );
  return { result, moveTo };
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
});
