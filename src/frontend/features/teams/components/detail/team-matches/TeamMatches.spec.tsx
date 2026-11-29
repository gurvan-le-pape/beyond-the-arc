// src/frontend/features/teams/components/detail/team-matches/TeamMatches.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import type { Team } from "../../../types/Team";
import type { TeamMatchHistory } from "../../../types/TeamMatchHistory";
import { TeamMatches } from "./index";

const TEAM = { id: 1 } as Team;

function match(
  id: number,
  startsAt: string,
  status: "completed" | "scheduled",
): TeamMatchHistory {
  const played = status === "completed";
  return {
    id,
    startsAt,
    status,
    homeTeam: { id: 1, number: 1, club: { id: 10, name: "Home Club" } },
    awayTeam: { id: 2, number: 1, club: { id: 20, name: `Away ${id}` } },
    homeTeamScore: played ? 80 : null,
    awayTeamScore: played ? 70 : null,
    forfeit: false,
  } as TeamMatchHistory;
}

describe("TeamMatches", () => {
  // Six played (past the five shown) and four to come (past the three shown).
  const SEASON = [
    ...[10, 9, 8, 7].map((id) =>
      match(
        id,
        `2027-03-${String(id).padStart(2, "0")}T18:00:00Z`,
        "scheduled",
      ),
    ),
    ...[6, 5, 4, 3, 2, 1].map((id) =>
      match(id, `2026-10-0${id}T18:00:00Z`, "completed"),
    ),
  ];

  it("shows played and upcoming matches, each with its own show-all", () => {
    renderWithIntl(<TeamMatches team={TEAM} matches={SEASON} />);

    expect(screen.getByText("Match history")).toBeInTheDocument();
    expect(screen.getByText("Upcoming matches")).toBeInTheDocument();
    expect(screen.getByText("See all matches (6)")).toBeInTheDocument();
    expect(screen.getByText("See all matches (4)")).toBeInTheDocument();
  });

  it("toggles between all matches and the first few", () => {
    renderWithIntl(<TeamMatches team={TEAM} matches={SEASON} />);

    fireEvent.click(screen.getByText("See all matches (6)"));
    expect(screen.getByText("See less")).toBeInTheDocument();
  });

  it("hides the upcoming section once the season is over", () => {
    renderWithIntl(
      <TeamMatches
        team={TEAM}
        matches={SEASON.filter((m) => m.status === "completed")}
      />,
    );

    expect(screen.queryByText("Upcoming matches")).not.toBeInTheDocument();
  });

  it("says so when no match has been played", () => {
    renderWithIntl(<TeamMatches team={TEAM} matches={[]} />);

    expect(
      screen.getByText("No matches played this season"),
    ).toBeInTheDocument();
  });
});
