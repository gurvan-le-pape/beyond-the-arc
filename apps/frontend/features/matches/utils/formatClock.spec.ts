// apps/frontend/features/matches/utils/formatClock.spec.ts
import { describe, expect, it } from "vitest";

import { formatClock } from "./formatClock";

describe("formatClock", () => {
  it("writes whole seconds as m:ss", () => {
    expect(formatClock(600)).toBe("10:00");
    expect(formatClock(595)).toBe("9:55");
    expect(formatClock(12)).toBe("0:12");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(1925)).toBe("32:05");
  });
});
