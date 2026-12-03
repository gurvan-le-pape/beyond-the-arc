// src/frontend/features/organizations/hooks/useLocationOptions.spec.tsx
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useLocationOptions } from "./useLocationOptions";

const committee = (
  id: number,
  leagueId: number,
  code: string,
  name: string,
) => ({
  id,
  leagueId,
  name: `COMITE ${name.toUpperCase()}`,
  department: { code, name },
});

vi.mock("@/features/organizations/committees/api/useCommittees", () => ({
  useCommittees: () => ({
    data: [
      committee(1, 7, "69", "Rhône"),
      committee(2, 3, "035", "Ille-et-Vilaine"),
      committee(3, 7, "01", "Ain"),
    ],
    isSuccess: true,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/features/organizations/leagues/api/useLeagues", () => ({
  useLeagues: () => ({
    data: [
      { id: 7, name: "LIGUE AURA", region: { name: "Auvergne-Rhône-Alpes" } },
      { id: 3, name: "LIGUE BRETAGNE", region: { name: "Bretagne" } },
      { id: 9, name: "LIGUE IDF", region: { name: "Île-de-France" } },
    ],
    isSuccess: true,
    error: null,
    refetch: vi.fn(),
  }),
}));

describe("useLocationOptions", () => {
  it("names each option by its place, leagues alphabetically, committees by department", () => {
    const { result } = renderHook(() => useLocationOptions());

    expect(result.current.leagues.map((l) => l.name)).toEqual([
      "Auvergne-Rhône-Alpes",
      "Bretagne",
      "Île-de-France",
    ]);
    expect(result.current.committees.map((c) => c.name)).toEqual([
      "1 · Ain",
      "35 · Ille-et-Vilaine",
      "69 · Rhône",
    ]);
  });

  it("keeps only the given league's committees", () => {
    const { result } = renderHook(() => useLocationOptions({ leagueId: 7 }));

    expect(result.current.committees.map((c) => c.id)).toEqual([3, 1]);
  });
});
