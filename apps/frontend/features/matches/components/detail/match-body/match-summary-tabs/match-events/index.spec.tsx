// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/index.spec.tsx
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchEvents } from "./index";
import { AWAY, EVENTS, HOME } from "./matchEventsFixtures";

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
  it("while the match is being played, gives the current period no end score and puts the newest play first", () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        isLive
      />,
    );

    // Q3 is still being played: it has no "Final", the periods before it end.
    expect(screen.queryByText(/^Final/)).not.toBeInTheDocument();
    expect(screen.getAllByText("End 2–3")).toHaveLength(2);
    // The side ahead now may not stay ahead, so nobody is ahead for good yet.
    expect(screen.queryByText("Ahead for good")).not.toBeInTheDocument();
    // The latest basket, Q3's home layup at 4–3, heads the list.
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("4–3");
  });

  it("between periods of a match being played, gives the last one its end score, never the final one", () => {
    // Level after Q4 and waiting for overtime, the score is not final.
    const atBuzzer = [
      ...EVENTS,
      eventOf({ id: 6, type: EventType.QUARTER_END, period: 3 }),
    ];
    renderWithIntl(
      <MatchEvents
        events={atBuzzer}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        isLive
      />,
    );

    expect(screen.getByText("End 4–3")).toBeInTheDocument();
    expect(screen.queryByText(/^Final/)).not.toBeInTheDocument();
  });

  it("reads a rebound in its miss's row, saying which one it was", () => {
    renderWithIntl(
      <MatchEvents
        events={[
          eventOf({
            id: 1,
            type: EventType.MISSED_LAYUP,
            at: 10,
            players: [
              { role: Role.SHOOTER, id: 10, teamId: HOME, name: "Ann" },
            ],
          }),
          eventOf({
            id: 2,
            type: EventType.DEFENSIVE_REBOUND,
            at: 12,
            players: [
              { role: Role.REBOUNDER, id: 20, teamId: AWAY, name: "Bea" },
            ],
          }),
        ]}
        periodScores={[{ period: 1, home: 0, away: 0 }]}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
      />,
    );

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(
      "Ann misses. Bea grabs the defensive rebound.",
    );
  });

  it("offers the players named so far while the box score, which lists the squads, is not written", async () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
        isLive
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /All players/ }));
    const options = screen
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toEqual(["#0 Player 10", "#0 Player 11", "#0 Player 20"]);
  });

  it("heads each period with the match's own score for it", () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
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
      />,
    );

    // Three of the five plays are the home side's, two the away side's.
    const rows = screen.getAllByRole("listitem");
    const named = (name: string) =>
      rows.filter((row) => row.textContent.includes(name)).length;
    expect(named("Home Club")).toBe(3);
    expect(named("Away Club")).toBe(2);
  });

  it("shows a filtered play with the match's score, not the score of the plays left", async () => {
    renderWithIntl(
      <MatchEvents
        events={EVENTS}
        periodScores={PERIOD_SCORES}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
      />,
    );

    await userEvent.setup().click(screen.getByRole("radio", { name: "Q3" }));

    // Q3's one basket makes it 4–3; counted alone it would read 2–0.
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("4–3");
  });

  it("says there is nothing to show for a match with no events", () => {
    renderWithIntl(
      <MatchEvents
        events={[]}
        periodScores={[]}
        homeTeam={team(HOME, "Home Club")}
        awayTeam={team(AWAY, "Away Club")}
      />,
    );

    expect(
      screen.getByText("No events available for this match."),
    ).toBeInTheDocument();
  });

  describe("a play's sentence", () => {
    // Events in Q1 at `at` seconds, each player [role, id, team, name].
    function play(
      id: number,
      type: string,
      at: number,
      players: [string, number, number, string][],
    ): MatchEvent {
      return eventOf({
        id,
        type,
        at,
        players: players.map(([role, playerId, teamId, name]) => ({
          role,
          id: playerId,
          teamId,
          name,
        })),
      });
    }

    // The row that says `text`, with `category`'s chip switched on if given.
    async function rowOf(
      events: MatchEvent[],
      text: string,
      category?: string,
    ) {
      renderWithIntl(
        <MatchEvents
          events={events}
          periodScores={[{ period: 1, home: 1, away: 0 }]}
          homeTeam={team(HOME, "Home Club")}
          awayTeam={team(AWAY, "Away Club")}
        />,
      );
      if (category)
        await userEvent
          .setup()
          .click(screen.getByRole("button", { name: new RegExp(category) }));
      const row = screen
        .getAllByRole("listitem")
        .find((item) => item.textContent.includes(text));
      if (!row) throw new Error(`no row says ${text}`);
      return row;
    }

    const links = (row: HTMLElement) =>
      within(row)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]);

    it("counts a foul's free throws made out of attempted", async () => {
      const row = await rowOf(
        [
          play(1, EventType.TWO_POINT_EXT_SHOOTING_FOUL, 60, [
            [Role.SHOOTER, 6, HOME, "Ana Shooter"],
            [Role.FOULER, 5, AWAY, "Bea Fouler"],
          ]),
          play(2, EventType.FREE_THROW_MADE, 60.001, [
            [Role.SHOOTER, 6, HOME, "Ana Shooter"],
          ]),
          play(3, EventType.FREE_THROW_MISSED, 60.002, [
            [Role.SHOOTER, 6, HOME, "Ana Shooter"],
          ]),
        ],
        "fouls",
      );

      expect(row).toHaveTextContent(
        "Bea Fouler fouls Ana Shooter on the shot. Free throws: 1 of 2.",
      );
    });

    it("names everyone a team's simultaneous substitutions bring in and take out, each a link", async () => {
      const sub = (id: number, exiting: string, entering: string) =>
        play(id, EventType.SUBSTITUTION, 120, [
          [Role.EXITING_PLAYER, id * 10, HOME, exiting],
          [Role.ENTERING_PLAYER, id * 10 + 1, HOME, entering],
        ]);
      const row = await rowOf(
        [sub(1, "Cleo Out", "Dina In"), sub(2, "Eva Out", "Fay In")],
        "come in",
        "Substitutions",
      );

      expect(row).toHaveTextContent(
        "Dina In and Fay In come in for Cleo Out and Eva Out.",
      );
      expect(links(row)).toEqual([
        ["Dina In", "/en/players/11"],
        ["Fay In", "/en/players/21"],
        ["Cleo Out", "/en/players/10"],
        ["Eva Out", "/en/players/20"],
      ]);
    });
  });
});
