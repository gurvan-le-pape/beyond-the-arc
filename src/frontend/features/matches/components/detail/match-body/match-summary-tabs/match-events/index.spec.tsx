// src/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/index.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchEvents } from "./index";
import { AWAY, EVENTS, HOME, TIP_OFF } from "./matchEventsFixtures";

const PERIOD_SCORES = [
  { period: 1, home: 2, away: 3 },
  { period: 2, home: 0, away: 0 },
  { period: 3, home: 2, away: 0 },
];

function team(id: number, name: string): MatchTeamWithStats {
  return {
    teamId: id,
    teamName: name,
    clubId: id * 10,
    clubName: name,
    players: [],
  } as unknown as MatchTeamWithStats;
}

describe("MatchEvents", () => {
  it("heads each period with the match's own score for it", () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        matchDate={TIP_OFF}
      />,
    );

    // Q1 ends 2–3 and Q2 adds nothing; the last period shows the final score.
    expect(screen.getAllByText("End 2–3")).toHaveLength(2);
    expect(screen.getByText("Final 4–3")).toBeInTheDocument();
  });

  it("names each play's own team, the home side's plays and the away side's", () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        matchDate={TIP_OFF}
      />,
    );

    // Three of the five plays are the home side's, two the away side's.
    const rows = screen.getAllByRole("listitem");
    const named = (name: string) =>
      rows.filter((row) => row.textContent.includes(name)).length;
    expect(named("Home Club")).toBe(3);
    expect(named("Away Club")).toBe(2);
  });

  it("says there is nothing to show for a match with no events", () => {
    renderWithIntl(
      <MatchEvents
        events={[]}
        periodScores={[]}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        matchDate={TIP_OFF}
      />,
    );

    expect(
      screen.getByText("No events available for this match."),
    ).toBeInTheDocument();
  });
});
