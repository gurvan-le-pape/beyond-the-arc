// apps/frontend/features/teams/components/detail/team-matches/TeamMatches.spec.tsx
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";
import { take } from "@/testing/take";

import type { TeamMatchHistory } from "../../../types/TeamMatchHistory";
import { TeamMatches } from "./index";

const TEAM_ID = 1;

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

/**
 * A match the team has played, from either side.
 *
 * @param opponent - the other club's name, with its own initial per row: it finds the row and gives the id
 * @param venue - which side the team was on
 * @param score - the team's score, then the opponent's
 * @param extra - a status or a forfeit flag, when the match has one
 * @returns the match as the API returns it
 */
function played(
  opponent: string,
  venue: "home" | "away",
  score: [number, number],
  extra: Partial<TeamMatchHistory> = {},
): TeamMatchHistory {
  const us = { id: TEAM_ID, number: 1, club: { id: 10, name: "Our Club" } };
  const them = { id: 99, number: 1, club: { id: 90, name: opponent } };
  const home = venue === "home";
  const [own, theirs] = score;
  return {
    id: opponent.codePointAt(0) ?? 0,
    startsAt: "2026-10-03T18:00:00Z",
    status: "completed",
    homeTeam: home ? us : them,
    awayTeam: home ? them : us,
    homeTeamScore: home ? own : theirs,
    awayTeamScore: home ? theirs : own,
    forfeit: false,
    ...extra,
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
    renderWithIntl(<TeamMatches teamId={TEAM_ID} matches={SEASON} />);

    expect(screen.getByText("Match history")).toBeInTheDocument();
    expect(screen.getByText("Upcoming matches")).toBeInTheDocument();
    expect(screen.getByText("See all matches (6)")).toBeInTheDocument();
    expect(screen.getByText("See all matches (4)")).toBeInTheDocument();
  });

  it("toggles between all matches and the first few", () => {
    renderWithIntl(<TeamMatches teamId={TEAM_ID} matches={SEASON} />);
    const matchAgainst = (club: string) =>
      screen.queryByRole("link", {
        name: `View match Home Club versus ${club}`,
      });
    // The oldest played match is the sixth, past the five shown.
    expect(matchAgainst("Away 2")).toBeInTheDocument();
    expect(matchAgainst("Away 1")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("See all matches (6)"));
    expect(matchAgainst("Away 1")).toBeInTheDocument();

    fireEvent.click(screen.getByText("See less"));
    expect(matchAgainst("Away 1")).not.toBeInTheDocument();
  });

  it("hides the upcoming section once the season is over", () => {
    renderWithIntl(
      <TeamMatches
        teamId={TEAM_ID}
        matches={SEASON.filter((m) => m.status === "completed")}
      />,
    );

    expect(screen.queryByText("Upcoming matches")).not.toBeInTheDocument();
  });

  it("says so when no match has been played", () => {
    renderWithIntl(<TeamMatches teamId={TEAM_ID} matches={[]} />);

    expect(
      screen.getByText("No matches played this season"),
    ).toBeInTheDocument();
  });

  describe("the result column, read from the team's own side", () => {
    const resultOf = (opponent: string) => {
      const row = screen.getByRole("row", { name: new RegExp(opponent) });
      const cells = within(row).getAllByRole("cell");
      return cells[cells.length - 1]?.textContent;
    };

    it("gives each played match its venue, its outcome and the team's score first", () => {
      renderWithIntl(
        <TeamMatches
          teamId={TEAM_ID}
          matches={[
            played("Alpha", "home", [80, 70]),
            played("Bravo", "away", [75, 60]),
            played("Charlie", "home", [70, 82]),
            played("Delta", "away", [0, 20], { forfeit: true }),
            played("Echo", "home", [0, 0], {
              status: "failed",
              homeTeamScore: null,
              awayTeamScore: null,
            }),
          ]}
        />,
      );

      expect(screen.getByText("vs Alpha")).toBeInTheDocument();
      expect(screen.getByText("at Bravo")).toBeInTheDocument();
      // The badge's letter is hidden from screen readers, which hear the word.
      expect(resultOf("Alpha")).toBe("WWin80–70");
      expect(resultOf("Bravo")).toBe("WWin75–60");
      expect(resultOf("Charlie")).toBe("LLoss70–82");
      expect(resultOf("Delta")).toBe("LLoss0–20forfeit");
      expect(resultOf("Echo")).toBe("Result unavailable");
    });

    it("heads the results with a live match, marked Live and scored so far from the team's side", () => {
      renderWithIntl(
        <TeamMatches
          teamId={TEAM_ID}
          matches={[
            played("Foxtrot", "away", [31, 28], {
              status: "live",
              startsAt: "2026-10-10T18:00:00Z",
            }),
            played("Alpha", "home", [80, 70]),
          ]}
        />,
      );

      expect(resultOf("Foxtrot")).toBe("Live31–28");
      const [, firstRow] = screen.getAllByRole("row");
      expect(firstRow).toHaveTextContent("at Foxtrot");
    });
  });

  it("dates a played match by its day, a fixture by its weekday and time, and gives a fixture no result", () => {
    renderWithIntl(
      <TeamMatches
        teamId={TEAM_ID}
        matches={[
          played("Foxtrot", "away", [0, 0], {
            status: "scheduled",
            startsAt: "2026-10-10T18:00:00Z",
            homeTeamScore: null,
            awayTeamScore: null,
          }),
          played("Alpha", "home", [80, 70]),
        ]}
      />,
    );

    const [history, upcoming] = take(screen.getAllByRole("table"), 2);
    const headers = (table: HTMLElement) =>
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent);
    const dateOf = (opponent: string) =>
      within(
        screen.getByRole("row", { name: new RegExp(opponent) }),
      ).getAllByRole("cell")[0]?.textContent;
    expect(headers(history)).toEqual(["Date", "Opponent", "Result"]);
    expect(headers(upcoming)).toEqual(["Date", "Opponent"]);
    // 18:00 UTC is 20:00 in Paris, the time zone every page shows.
    expect(dateOf("Alpha")).toBe("Oct 3");
    expect(dateOf("Foxtrot")).toBe("Sat, Oct 10, 08:00 PM");
  });
});
