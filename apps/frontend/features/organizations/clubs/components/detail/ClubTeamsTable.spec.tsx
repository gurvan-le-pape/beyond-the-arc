// apps/frontend/features/organizations/clubs/components/detail/ClubTeamsTable.spec.tsx
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ClubTeamInfo } from "@/features/organizations/clubs/types/ClubDetailed";
import type { ClubTeamStanding } from "@/features/organizations/clubs/types/ClubTeamStanding";
import { formatTeamName } from "@/shared/utils/teamName";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { ClubTeamsTable } from "./ClubTeamsTable";

/** The record the club detail still carries: stale, so it must not show. */
const STALE = {
  rank: 9,
  poolSize: 10,
  points: 0,
  gamesPlayed: 0,
  gamesWon: 0,
  gamesLost: 0,
  gamesForfeited: 0,
  pointDifference: 0,
  poolId: 1,
};

/** Two seniors teams; team 2 plays and passes a team, team 1 is idle. */
const TEAMS = [1, 2].map(
  (id) =>
    ({
      id,
      number: id,
      category: "Seniors",
      gender: "male",
      pool: {
        id,
        letter: "A",
        championship: { level: "regional", division: 1 },
      },
      standing: STALE,
    }) as unknown as ClubTeamInfo,
);

function standing(
  teamId: number,
  rank: number,
  officialRank: number,
  isPlaying: boolean,
): ClubTeamStanding {
  return {
    ...STALE,
    teamId,
    rank,
    officialRank,
    isPlaying,
    gamesPlayed: 13,
    gamesWon: 7,
    gamesLost: 6,
  };
}

/** A team's row, found by its link, named for the team. */
const linkOf = (number: number) =>
  screen.getByRole("link", {
    name: new RegExp(`^${formatTeamName("Club", number)} · Seniors`),
  });
const rowOf = (number: number) => linkOf(number).closest("tr")!;

describe("ClubTeamsTable", () => {
  it("ranks each team as it stands, the one playing marked Live with its move in its row link", () => {
    renderWithIntl(
      <ClubTeamsTable
        clubName="Club"
        teams={TEAMS}
        standings={[standing(1, 4, 4, false), standing(2, 2, 3, true)]}
      />,
    );

    expect(within(rowOf(1)).getByText("4 / 10")).toBeInTheDocument();
    expect(within(rowOf(1)).queryByText("Live")).not.toBeInTheDocument();
    expect(within(rowOf(2)).getByText("2 / 10")).toBeInTheDocument();
    expect(within(rowOf(2)).getByText("Live")).toBeInTheDocument();
    expect(within(rowOf(2)).getAllByText("7–6–0")).not.toHaveLength(0);
    expect(screen.queryByText("9 / 10")).not.toBeInTheDocument();
    expect(linkOf(2)).toHaveAccessibleName(
      `${formatTeamName("Club", 2)} · Seniors · Men · up from 3rd`,
    );
    expect(linkOf(1)).toHaveAccessibleName(
      `${formatTeamName("Club", 1)} · Seniors · Men`,
    );
    expect(
      screen.getByText(/^Matches being played count at their current score/),
    ).toBeInTheDocument();
  });

  it("shows the official ranks with no note while no team plays", () => {
    renderWithIntl(
      <ClubTeamsTable
        clubName="Club"
        teams={TEAMS}
        standings={[standing(1, 4, 4, false), standing(2, 3, 3, false)]}
      />,
    );

    expect(within(rowOf(2)).getByText("3 / 10")).toBeInTheDocument();
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Matches being played count/)).toBeNull();
  });
});
