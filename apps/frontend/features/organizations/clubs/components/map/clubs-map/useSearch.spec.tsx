// apps/frontend/features/organizations/clubs/components/map/clubs-map/useSearch.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ClubBasic } from "../../../types/ClubBasic";
import { useSearch } from "./useSearch";

/**
 * Most cities are stored as the federation spells them, in capitals without
 * accents; a few keep theirs. One club has no city at all.
 */
const CLUBS = [
  { id: 1, name: "Golbey Épinal BC", city: "EPINAL", zipCode: "88000" },
  { id: 2, name: "ASVEL", city: "Villeurbanne", zipCode: "69100" },
  {
    id: 3,
    name: "Étoile de Charleville",
    city: "Charleville-Mézières",
    zipCode: "08000",
  },
  { id: 4, name: "Basket Club Sans Ville", city: null, zipCode: null },
] as ClubBasic[];

function searchFor(query: string) {
  const { result } = renderHook(() => useSearch(CLUBS));
  act(() => result.current.setQuery(query));
  return result.current.results.map((club) => club.id);
}

describe("the clubs map's search", () => {
  it("lists every club while the query is blank", () => {
    expect(searchFor("   ")).toEqual([1, 2, 3, 4]);
  });

  it("finds a club by its name, ignoring case and spaces around the query", () => {
    expect(searchFor("  asvel ")).toEqual([2]);
  });

  it("finds a club by its city", () => {
    expect(searchFor("villeurbanne")).toEqual([2]);
  });

  it("finds a club by its postcode", () => {
    expect(searchFor("08000")).toEqual([3]);
  });

  it("matches an accented query against a city stored without accents", () => {
    expect(searchFor("Épinal")).toEqual([1]);
  });

  it("matches a query without accents against a name or city that has them", () => {
    expect(searchFor("etoile")).toEqual([3]);
    expect(searchFor("mezieres")).toEqual([3]);
  });

  it("lists every club again once the search is cleared", () => {
    const { result } = renderHook(() => useSearch(CLUBS));
    act(() => result.current.setQuery("asvel"));
    act(() => result.current.clearSearch());

    expect(result.current.query).toBe("");
    expect(result.current.results).toHaveLength(4);
  });
});
