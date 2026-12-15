// apps/frontend/features/shot-chart/utils/getTooltipPosition.spec.ts
import { afterEach, describe, expect, it, vi } from "vitest";

import { getTooltipPosition } from "./getTooltipPosition";

describe("getTooltipPosition", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sits below and right of the cursor", () => {
    vi.stubGlobal("innerWidth", 1000);
    vi.stubGlobal("innerHeight", 800);
    expect(getTooltipPosition(100, 100)).toEqual({ left: 112, top: 112 });
  });

  it("moves back inside the right and bottom edges", () => {
    vi.stubGlobal("innerWidth", 1000);
    vi.stubGlobal("innerHeight", 800);
    expect(getTooltipPosition(990, 790)).toEqual({ left: 768, top: 678 });
  });

  it("keeps its gap from the left and top in a viewport too small for it", () => {
    vi.stubGlobal("innerWidth", 200);
    vi.stubGlobal("innerHeight", 100);
    expect(getTooltipPosition(5, 5)).toEqual({ left: 12, top: 12 });
  });
});
