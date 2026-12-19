// apps/backend/modules/matches/live-cache-ttl.spec.ts
import { CACHE_TTL, MatchStatus } from "@common/constants";

import { matchesCacheTtl } from "./live-cache-ttl";

const match = (status: string) => ({ id: 1, status });

describe("matchesCacheTtl", () => {
  it("caches a list holding a live match for the engine's tick", () => {
    expect(
      matchesCacheTtl([match(MatchStatus.COMPLETED), match(MatchStatus.LIVE)]),
    ).toBe(CACHE_TTL.LIVE_DATA);
  });

  it("reads a page's items the same way", () => {
    expect(
      matchesCacheTtl({ items: [match(MatchStatus.LIVE)], total: 1 }),
    ).toBe(CACHE_TTL.LIVE_DATA);
  });

  it("caches a list with nothing live for a minute, an empty one included", () => {
    expect(
      matchesCacheTtl([
        match(MatchStatus.COMPLETED),
        match(MatchStatus.SCHEDULED),
      ]),
    ).toBe(CACHE_TTL.DYNAMIC_DATA);
    expect(matchesCacheTtl([])).toBe(CACHE_TTL.DYNAMIC_DATA);
    expect(matchesCacheTtl({ items: [], total: 0 })).toBe(
      CACHE_TTL.DYNAMIC_DATA,
    );
  });

  it("looks inside a page of championship groups, at their matches", () => {
    const group = (...statuses: string[]) => ({
      championship: { id: 1 },
      matches: statuses.map(match),
    });

    expect(
      matchesCacheTtl({
        items: [group(MatchStatus.COMPLETED), group(MatchStatus.LIVE)],
      }),
    ).toBe(CACHE_TTL.LIVE_DATA);
    expect(
      matchesCacheTtl({ items: [group(MatchStatus.COMPLETED), group()] }),
    ).toBe(CACHE_TTL.DYNAMIC_DATA);
  });
});
