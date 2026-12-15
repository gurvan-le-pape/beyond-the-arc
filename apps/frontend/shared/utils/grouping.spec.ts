// apps/frontend/shared/utils/grouping.spec.ts
import { describe, expect, it } from "vitest";

import { groupBy } from "./grouping";

describe("groupBy", () => {
  it("buckets items by key, keeping input order inside each bucket", () => {
    const matches = [
      { id: 1, round: 2 },
      { id: 2, round: 1 },
      { id: 3, round: 2 },
    ];

    expect(groupBy(matches, (match) => match.round)).toEqual({
      1: [{ id: 2, round: 1 }],
      2: [
        { id: 1, round: 2 },
        { id: 3, round: 2 },
      ],
    });
  });

  it("is empty for no items", () => {
    expect(groupBy([], () => "x")).toEqual({});
  });
});
