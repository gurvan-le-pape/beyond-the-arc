// src/frontend/features/competitions/championships/components/list/championships-overview/useOrganisers.spec.tsx
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useOrganisers } from "./useOrganisers";

vi.mock("@/features/organizations/leagues/api/useLeagues", () => ({
  useLeagues: () => ({
    data: [
      { id: 2, region: { code: "84", name: "Auvergne-Rhône-Alpes" } },
      { id: 1, region: { code: "11", name: "Île-de-France" } },
    ],
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/features/organizations/committees/api/useCommittees", () => ({
  useCommittees: () => ({
    data: [
      { id: 20, leagueId: 2, department: { code: "2A", name: "Corse-du-Sud" } },
      { id: 10, leagueId: 2, department: { code: "01", name: "Ain" } },
    ],
    error: null,
    refetch: vi.fn(),
  }),
}));

describe("useOrganisers", () => {
  it("lists the leagues by region name for the regional tab", () => {
    const { result } = renderHook(() => useOrganisers("regional"));
    expect(result.current.organisers.map((o) => o.name)).toEqual([
      "Auvergne-Rhône-Alpes",
      "Île-de-France",
    ]);
  });

  it("lists the committees in department order, grouped by region", () => {
    const { result } = renderHook(() => useOrganisers("departmental"));
    expect(result.current.organisers).toEqual([
      { id: 10, name: "Ain", code: "1", group: "Auvergne-Rhône-Alpes" },
      {
        id: 20,
        name: "Corse-du-Sud",
        code: "2A",
        group: "Auvergne-Rhône-Alpes",
      },
    ]);
  });
});
