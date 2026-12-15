// apps/frontend/features/organizations/clubs/api/clubsKeys.spec.ts
import { hashKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { clubsKeys } from "./clubsKeys";

describe("clubsKeys.search", () => {
  it("gives a search without filters the key of one with them left undefined", () => {
    // The quick search passes no filters; the club filter passes both, unset.
    expect(hashKey(clubsKeys.search("monaco"))).toBe(
      hashKey(
        clubsKeys.search("monaco", {
          committeeId: undefined,
          leagueId: undefined,
        }),
      ),
    );
  });

  it("keeps a scoped search apart from an unscoped one", () => {
    expect(hashKey(clubsKeys.search("monaco", { leagueId: 3 }))).not.toBe(
      hashKey(clubsKeys.search("monaco")),
    );
  });
});
