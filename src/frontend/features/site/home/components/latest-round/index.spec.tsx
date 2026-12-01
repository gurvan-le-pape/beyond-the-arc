// src/frontend/features/site/home/components/latest-round/index.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import type { RecentPool } from "@/features/competitions/pools/types/RecentPool";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { LatestRound } from "./index";

const CHAMPIONSHIP = {
  id: 238,
  seasonYear: "2026-2027",
  level: "regional",
  category: "Seniors",
  gender: "male",
  division: 1,
  leagueId: 1,
  leagueName: "Bretagne",
  committeeId: null,
  committeeName: null,
  pools: [],
} as unknown as Championship;

const POOL = {
  id: 665,
  letter: "A",
  championshipId: 238,
  nbMatchdays: 18,
  matchday: 4,
  playedAt: "2026-10-17T20:00:00Z",
} as unknown as RecentPool;

const standing = (teamId: number, rank: number) =>
  ({
    teamId,
    rank,
    teamNumber: 1,
    clubName: `Club ${teamId}`,
    points: 10 - rank,
    gamesPlayed: 4,
    gamesWon: 3,
    gamesLost: 1,
    gamesForfeited: 0,
    pointsFor: 300,
    pointsAgainst: 280,
    pointDifference: 20,
    form: [],
  }) as StandingRow;

describe("LatestRound", () => {
  it("previews the top five of the pool's standings, linking to the full table", () => {
    const standings = [1, 2, 3, 4, 5, 6, 7].map((id) => standing(id, id));

    renderWithIntl(
      <LatestRound
        championship={CHAMPIONSHIP}
        pool={POOL}
        matches={[]}
        standings={standings}
      />,
    );

    expect(screen.getByText("Standings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Club 5/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Club 6/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Full table/ })).toHaveAttribute(
      "href",
      expect.stringContaining("/championships/238?pool=665"),
    );
  });
});
