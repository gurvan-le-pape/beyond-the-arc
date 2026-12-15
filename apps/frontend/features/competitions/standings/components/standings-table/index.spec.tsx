// apps/frontend/features/competitions/standings/components/standings-table/index.spec.tsx
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { StandingsTable } from ".";

function row(
  teamId: number,
  rank: number,
  overrides: Partial<StandingRow> = {},
): StandingRow {
  return {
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
    form: [
      { matchId: 1, result: "W" },
      { matchId: 2, result: "L" },
    ],
    ...overrides,
  };
}

/** The point-difference cell of a club's row, found by its column header. */
function pointDifferenceOf(club: string) {
  const headers = screen.getAllByRole("columnheader");
  const column = headers.findIndex(
    (header) => within(header).queryByTitle("Point difference") !== null,
  );
  const clubRow = screen.getByRole("row", { name: new RegExp(club) });
  return within(clubRow).getAllByRole("cell")[column];
}

describe("StandingsTable", () => {
  it("titles the table Standings and gives each team a row linking to it", () => {
    renderWithIntl(<StandingsTable standings={[row(5, 1), row(6, 2)]} />);

    expect(screen.getByText("Standings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Club 5/ })).toHaveAttribute(
      "href",
      expect.stringContaining("/teams/5"),
    );
    expect(screen.getByRole("link", { name: /Club 6/ })).toBeInTheDocument();
  });

  it("shows the full columns, form included, with a signed point difference", () => {
    renderWithIntl(<StandingsTable standings={[row(5, 1)]} />);

    const table = screen.getByRole("table");
    expect(within(table).getByText("+20")).toBeInTheDocument();
    expect(within(table).getByText("Won")).toBeInTheDocument();
    expect(within(table).getByText("Lost")).toBeInTheDocument();
  });

  it("signs a negative point difference with a minus and leaves zero bare", () => {
    renderWithIntl(
      <StandingsTable
        standings={[
          row(5, 1, { pointDifference: 20 }),
          row(6, 2, { pointDifference: 0 }),
          row(7, 3, { pointDifference: -12 }),
        ]}
      />,
    );

    expect(pointDifferenceOf("Club 5")).toHaveTextContent(/^\+20$/);
    expect(pointDifferenceOf("Club 6")).toHaveTextContent(/^0$/);
    expect(pointDifferenceOf("Club 7")).toHaveTextContent(/^-12$/);
  });

  it("shows the record and no form in the summary variant, with its action", () => {
    renderWithIntl(
      <StandingsTable
        standings={[row(5, 1)]}
        variant="summary"
        action={<span>Full table</span>}
      />,
    );

    const table = screen.getByRole("table");
    expect(within(table).getByText("3–1–0")).toBeInTheDocument();
    expect(within(table).queryByText("Won")).not.toBeInTheDocument();
    expect(screen.getByText("Full table")).toBeInTheDocument();
  });

  it("says so when the pool has no standings yet", () => {
    renderWithIntl(<StandingsTable standings={[]} />);

    expect(screen.getByText("No standings available yet")).toBeInTheDocument();
  });

  it("uses the French copy", () => {
    renderWithIntl(<StandingsTable standings={[]} />, "fr");

    expect(screen.getByText("Classement")).toBeInTheDocument();
  });
});
