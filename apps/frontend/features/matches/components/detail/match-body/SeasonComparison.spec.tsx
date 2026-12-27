// apps/frontend/features/matches/components/detail/match-body/SeasonComparison.spec.tsx
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { SeasonComparison } from "./SeasonComparison";

const HOME = { teamId: 1, teamName: "Home Club" } as MatchTeam;
const AWAY = { teamId: 2, teamName: "Away Club" } as MatchTeam;

const UNAVAILABLE = "The standings aren't available at the moment.";
const NO_RESULTS = "Neither team has a result in this pool yet.";

const standing = (teamId: number, row: Partial<StandingRow>): StandingRow => ({
  teamId,
  rank: 1,
  teamNumber: 1,
  clubName: `Club ${teamId}`,
  points: 0,
  gamesPlayed: 0,
  gamesWon: 0,
  gamesLost: 0,
  gamesForfeited: 0,
  pointsFor: 0,
  pointsAgainst: 0,
  pointDifference: 0,
  form: [],
  ...row,
});

const compare = (standings: StandingRow[] | null) =>
  renderWithIntl(
    <SeasonComparison homeTeam={HOME} awayTeam={AWAY} standings={standings} />,
  );

/** One line of the comparison: its home value, then its away value. */
const values = (label: string) =>
  within(screen.getByRole("row", { name: new RegExp(label) }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

describe("SeasonComparison", () => {
  it("puts each team's own row on its side, whatever the table's order", () => {
    compare([
      standing(3, { rank: 1, points: 12 }),
      standing(2, {
        rank: 2,
        points: 9,
        gamesPlayed: 5,
        gamesWon: 4,
        gamesLost: 1,
        pointDifference: 31,
        form: [{ matchId: 1, result: "W" }],
      }),
      standing(1, {
        rank: 5,
        points: 6,
        gamesPlayed: 5,
        gamesWon: 1,
        gamesLost: 4,
        pointDifference: -20,
        form: [
          { matchId: 1, result: "L" },
          { matchId: 2, result: "F" },
        ],
      }),
    ]);

    expect(values("Rank")).toEqual(["5", "2"]);
    expect(values("Points")).toEqual(["6", "9"]);
    expect(values("Games won")).toEqual(["1", "4"]);
    expect(values("Games lost")).toEqual(["4", "1"]);
    expect(values("Point difference")).toEqual(["-20", "+31"]);
    expect(values("Form")).toEqual(["LLostFForfeited", "WWon"]);
  });

  it("says standings that failed to load are unavailable, not empty", () => {
    compare(null);

    expect(screen.getByText(UNAVAILABLE)).toBeVisible();
    expect(screen.queryByText(NO_RESULTS)).not.toBeInTheDocument();
  });

  it("does not take a team missing from the table for one with no result", () => {
    compare([standing(1, { gamesPlayed: 3 })]);

    expect(screen.getByText(UNAVAILABLE)).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says neither team has a result before the pool's first matches", () => {
    compare([standing(1, {}), standing(2, {})]);

    expect(screen.getByText(NO_RESULTS)).toBeVisible();
    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
  });

  it("still compares the teams when only one has played", () => {
    compare([
      standing(1, { rank: 1, gamesPlayed: 1, gamesWon: 1, points: 2 }),
      standing(2, { rank: 2 }),
    ]);

    expect(values("Games won")).toEqual(["1", "0"]);
    expect(
      within(screen.getByRole("row", { name: /Form/ })).getAllByText(
        "No games yet",
      ),
    ).toHaveLength(2);
  });
});
