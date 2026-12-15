// apps/frontend/features/organizations/utils/namesMatch.spec.ts
import { describe, expect, it } from "vitest";

import { namesMatch } from "./namesMatch";

describe("namesMatch", () => {
  it("ignores case, accents, punctuation and spacing", () => {
    expect(namesMatch("ARDECHE", "Ardèche")).toBe(true);
    expect(namesMatch("COTES D'ARMOR", "Côtes-d'Armor")).toBe(true);
  });

  it("tells different names apart", () => {
    expect(namesMatch("SUD", "Provence-Alpes-Côte d'Azur")).toBe(false);
  });
});
