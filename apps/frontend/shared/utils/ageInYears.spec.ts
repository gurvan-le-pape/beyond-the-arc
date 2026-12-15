// apps/frontend/shared/utils/ageInYears.spec.ts
import { describe, expect, it } from "vitest";

import { ageInYears } from "./ageInYears";

describe("ageInYears", () => {
  it("adds the year on the birthday, not the day before", () => {
    expect(ageInYears("2000-06-15", new Date(2026, 5, 14))).toBe(25);
    expect(ageInYears("2000-06-15", new Date(2026, 5, 15))).toBe(26);
  });

  it("counts a 29 February birthday from 1 March in a common year", () => {
    expect(ageInYears("2004-02-29", new Date(2025, 1, 28))).toBe(20);
    expect(ageInYears("2004-02-29", new Date(2025, 2, 1))).toBe(21);
    expect(ageInYears("2004-02-29", new Date(2028, 1, 29))).toBe(24);
  });

  it("is 0 in the first year", () => {
    expect(ageInYears("2026-01-10", new Date(2026, 11, 31))).toBe(0);
  });
});
