// apps/frontend/features/matches/components/list/matches-by-round/index.spec.tsx
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { playedMatch } from "@/features/matches/utils/matchRowFixtures";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchesByRound } from "./index";

/*
 * Three rounds: the first two have results, the third is still to play. Every
 * match starts at the same time, so each round is one list.
 */
const MATCHES = [
  playedMatch({ id: 1, matchday: 1 }),
  playedMatch({ id: 2, matchday: 2 }),
  playedMatch({ id: 3, matchday: 2 }),
  scheduledMatch(4, 3),
];

function scheduledMatch(id: number, matchday: number) {
  return playedMatch({
    id,
    matchday,
    status: MatchStatus.SCHEDULED,
    homeTeamScore: null,
    awayTeamScore: null,
    periodScores: [],
  });
}

function shownMatchIds() {
  return screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("href")?.split("/").pop());
}

describe("MatchesByRound", () => {
  it("opens on the latest round with a result", () => {
    renderWithIntl(<MatchesByRound matches={MATCHES} />);

    expect(screen.getByText("Round 2")).toBeInTheDocument();
    expect(shownMatchIds()).toEqual(["2", "3"]);
  });

  it("steps round by round and stops at the first and the last", async () => {
    const user = userEvent.setup();
    renderWithIntl(<MatchesByRound matches={MATCHES} />);
    const previous = screen.getByRole("button", { name: "Previous round" });
    const next = screen.getByRole("button", { name: "Next round" });

    await user.click(next);
    expect(screen.getByText("Round 3")).toBeInTheDocument();
    expect(shownMatchIds()).toEqual(["4"]);
    expect(next).toBeDisabled();

    await user.click(previous);
    await user.click(previous);
    expect(screen.getByText("Round 1")).toBeInTheDocument();
    expect(shownMatchIds()).toEqual(["1"]);
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
  });

  it("keeps several matches open, across a change of round", async () => {
    const user = userEvent.setup();
    renderWithIntl(<MatchesByRound matches={MATCHES} />);

    for (const chevron of screen.getAllByRole("button", { expanded: false })) {
      await user.click(chevron);
    }
    expect(screen.getAllByRole("table")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Next round" }));
    await user.click(screen.getByRole("button", { name: "Previous round" }));
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });
});
