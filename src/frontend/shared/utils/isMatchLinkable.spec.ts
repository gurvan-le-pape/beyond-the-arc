// src/frontend/shared/utils/isMatchLinkable.spec.ts
import { describe, expect, it } from "vitest";

import { MatchStatus } from "@/shared/constants/match-statuses";

import { isMatchLinkable } from "./isMatchLinkable";

describe("isMatchLinkable", () => {
  it.each([
    MatchStatus.SCHEDULED,
    MatchStatus.GENERATING,
    MatchStatus.COMPLETED,
  ])("links a %s match", (status) =>
    expect(isMatchLinkable(status)).toBe(true),
  );

  it("does not link a failed match", () => {
    expect(isMatchLinkable(MatchStatus.FAILED)).toBe(false);
  });
});
