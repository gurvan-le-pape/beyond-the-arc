// src/frontend/shared/utils/formatRecord.spec.ts
import { describe, expect, it } from "vitest";

import { formatRecord } from "./formatRecord";

describe("formatRecord", () => {
  it("writes wins, losses and forfeits joined by en dashes", () => {
    expect(
      formatRecord({ gamesWon: 12, gamesLost: 4, gamesForfeited: 1 }),
    ).toBe("12–4–1");
  });
});
