// apps/frontend/features/organizations/utils/organiser.spec.ts
import { describe, expect, it } from "vitest";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";

import {
  compareDepartments,
  departmentCode,
  matchesDepartment,
  organiserFromCommittee,
  organiserFromLeague,
} from "./organiser";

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

describe("organisers", () => {
  const committee = {
    id: 7,
    leagueId: 1,
    department: { code: "01", name: "Ain" },
  } as Committee;

  it("keys a committee by its department number without leading zeros", () => {
    expect(departmentCode(committee)).toBe("1");
    expect(organiserFromCommittee(committee, "Auvergne-Rhône-Alpes")).toEqual({
      id: 7,
      name: "Ain",
      code: "1",
      group: "Auvergne-Rhône-Alpes",
    });
  });

  it("keys a league by its region's shape", () => {
    const league = {
      id: 3,
      region: { code: "11", name: "Île-de-France" },
    } as League;
    expect(organiserFromLeague(league)).toMatchObject({
      id: 3,
      name: "Île-de-France",
    });
    expect(organiserFromLeague(league).code).toBeDefined();
  });
});
