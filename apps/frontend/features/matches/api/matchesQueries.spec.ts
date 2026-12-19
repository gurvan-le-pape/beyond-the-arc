// apps/frontend/features/matches/api/matchesQueries.spec.ts
import { describe, expect, it } from "vitest";

import { matchesQueries } from "./matchesQueries";

type DayQuery = Parameters<
  Extract<
    ReturnType<typeof matchesQueries.day>["refetchInterval"],
    (query: never) => unknown
  >
>[0];

/** A day query whose last answer held matches of these statuses, one championship each. */
function answered(...statuses: string[]): DayQuery {
  return {
    state: {
      data: {
        items: statuses.map((status) => ({ matches: [{ status }] })),
      },
    },
  } as unknown as DayQuery;
}

describe("matchesQueries.day", () => {
  const { refetchInterval } = matchesQueries.day({ date: "2026-12-19" });

  it("asks again every 5 seconds while any championship on the page has a live match", () => {
    expect(refetchInterval(answered("completed", "live", "scheduled"))).toBe(
      5000,
    );
  });

  it("stops asking once nothing on the page is live, or before the first answer", () => {
    expect(refetchInterval(answered("completed", "scheduled"))).toBe(false);
    expect(refetchInterval({ state: {} } as unknown as DayQuery)).toBe(false);
  });
});
