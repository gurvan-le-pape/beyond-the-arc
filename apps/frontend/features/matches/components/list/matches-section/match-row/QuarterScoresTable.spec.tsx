// apps/frontend/features/matches/components/list/matches-section/match-row/QuarterScoresTable.spec.tsx
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { playedMatch } from "@/features/matches/utils/matchRowFixtures";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { formatTeamName } from "@/shared/utils/teamName";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { QuarterScoresTable } from "./QuarterScoresTable";

const HOME = formatTeamName("Home Club", 1);
const AWAY = formatTeamName("Away Club", 1);

/** Each body row's cells, as text. */
function rowCells(): string[][] {
  const [, ...rows] = screen.getAllByRole("row");
  return rows.map((row) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent ?? ""),
  );
}

describe("QuarterScoresTable", () => {
  it("shows each side's points per quarter, then its final score", () => {
    renderWithIntl(<QuarterScoresTable match={playedMatch()} />);

    expect(
      screen.getAllByRole("columnheader").map((h) => h.textContent),
    ).toEqual(["Team", "Q1", "Q2", "Q3", "Q4", "T"]);
    expect(rowCells()).toEqual([
      [HOME, "20", "18", "22", "20", "80"],
      [AWAY, "15", "20", "17", "18", "70"],
    ]);
  });

  it("adds every overtime period up in one column", () => {
    const match = playedMatch({
      overtime: true,
      homeTeamScore: 92,
      awayTeamScore: 90,
      periodScores: [
        { period: 1, home: 20, away: 20 },
        { period: 2, home: 20, away: 20 },
        { period: 3, home: 20, away: 20 },
        { period: 4, home: 20, away: 20 },
        { period: 5, home: 5, away: 5 },
        { period: 6, home: 7, away: 5 },
      ],
    });
    renderWithIntl(<QuarterScoresTable match={match} />);

    expect(rowCells()).toEqual([
      [HOME, "20", "20", "20", "20", "12", "92"],
      [AWAY, "20", "20", "20", "20", "10", "90"],
    ]);
  });

  it("reads 0 per quarter and no total for a match not yet played", () => {
    const match = playedMatch({
      status: MatchStatus.SCHEDULED,
      homeTeamScore: null,
      awayTeamScore: null,
      periodScores: [],
    });
    renderWithIntl(<QuarterScoresTable match={match} />);

    expect(rowCells()).toEqual([
      [HOME, "0", "0", "0", "0", ""],
      [AWAY, "0", "0", "0", "0", ""],
    ]);
  });
});
