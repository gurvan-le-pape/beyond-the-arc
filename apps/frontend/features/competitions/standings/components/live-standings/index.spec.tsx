// apps/frontend/features/competitions/standings/components/live-standings/index.spec.tsx
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { LiveStandingRow } from "@/features/competitions/standings/types/LiveStandingRow";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import { formatTeamName } from "@/shared/utils/teamName";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { LiveStandings } from ".";

/** Officially 1, 2, 3; as it stands, team 3 leads its match and passes team 2, which trails. */
const OFFICIAL = [row(1, 1, 8), row(2, 2, 7), row(3, 3, 6)];
const live = (isPlaying: boolean): LiveStandingRow[] => [
  { ...row(1, 1, 8), officialRank: 1, isPlaying: false },
  { ...row(3, 2, isPlaying ? 8 : 6), officialRank: 3, isPlaying },
  { ...row(2, 3, isPlaying ? 8 : 7), officialRank: 2, isPlaying },
];

function row(teamId: number, rank: number, points: number): StandingRow {
  return {
    teamId,
    rank,
    teamNumber: 1,
    clubName: `Club ${teamId}`,
    points,
    gamesPlayed: 4,
    gamesWon: 2,
    gamesLost: 2,
    gamesForfeited: 0,
    pointsFor: 300,
    pointsAgainst: 300,
    pointDifference: 0,
    form: [],
  };
}

/** A team's row link name, with its move when it has one. */
function name(teamId: number, move?: string) {
  const team = formatTeamName(`Club ${teamId}`, 1);
  return move ? `${team}, ${move}` : team;
}

/** The team names in table order, from the rows' links. */
const order = () =>
  screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("aria-label"))
    .filter((name) => name?.startsWith("Club"));

describe("LiveStandings", () => {
  it("shows the official table with no switch while nobody is playing", () => {
    renderWithIntl(
      <LiveStandings
        official={OFFICIAL}
        live={live(false).map((r) => ({ ...r, rank: r.officialRank }))}
      />,
    );

    expect(order()).toEqual([name(1), name(2), name(3)]);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("shows the table as it stands while a team plays: the playing teams marked, each move said in its row's link", () => {
    renderWithIntl(<LiveStandings official={OFFICIAL} live={live(true)} />);

    expect(screen.getByRole("switch", { name: "As it stands" })).toBeChecked();
    expect(order()).toEqual([
      name(1),
      name(3, "up from 3rd"),
      name(2, "down from 2nd"),
    ]);
    const club3 = screen.getByRole("row", { name: /Club 3/ });
    expect(within(club3).getByText("Live")).toBeInTheDocument();
    const club1 = screen.getByRole("row", { name: /Club 1/ });
    expect(within(club1).queryByText("Live")).not.toBeInTheDocument();
    expect(
      screen.getByText(/^Matches being played count at their current score/),
    ).toBeInTheDocument();
  });

  it("switches to the official table, with no moves or Live labels, and back", async () => {
    const user = userEvent.setup();
    renderWithIntl(<LiveStandings official={OFFICIAL} live={live(true)} />);

    await user.click(screen.getByText("As it stands"));
    expect(order()).toEqual([name(1), name(2), name(3)]);
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(
      screen.getByText("The official table: completed matches only."),
    ).toBeInTheDocument();

    await user.click(screen.getByText("As it stands"));
    expect(order()[1]).toBe(name(3, "up from 3rd"));
  });
});
