// src/frontend/features/organizations/utils/organiser.spec.ts
import { describe, expect, it } from "vitest";

import { compareDepartments, matchesDepartment } from "./organiser";

describe("compareDepartments", () => {
  it("orders by number, then the Corsican letter", () => {
    expect(["3", "2B", "10", "1", "2A", "95"].sort(compareDepartments)).toEqual(
      ["1", "2A", "2B", "3", "10", "95"],
    );
  });
});

describe("matchesDepartment", () => {
  const ain = { code: "1", name: "Ain" };
  const corse = { code: "2A", name: "Corse-du-Sud" };

  it("matches the number exactly, leading zeros aside", () => {
    expect(matchesDepartment(ain, "01")).toBe(true);
    expect(matchesDepartment(ain, "1")).toBe(true);
    expect(matchesDepartment(corse, "2a")).toBe(true);
    expect(matchesDepartment(corse, "2")).toBe(false);
  });

  it("matches part of the name, case and accents aside", () => {
    expect(matchesDepartment(corse, "corse")).toBe(true);
    expect(matchesDepartment(ain, "lyon")).toBe(false);
  });
});
