// apps/frontend/features/matches/utils/periods.spec.ts
import { describe, expect, it } from "vitest";

import { overtimeNumber } from "./periods";

describe("overtimeNumber", () => {
  it("numbers the overtimes from 1 and leaves the quarters out", () => {
    expect([1, 4, 5, 6].map(overtimeNumber)).toEqual([null, null, 1, 2]);
  });
});
