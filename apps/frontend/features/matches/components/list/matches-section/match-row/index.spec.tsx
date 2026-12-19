// apps/frontend/features/matches/components/list/matches-section/match-row/index.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { playedMatch } from "@/features/matches/utils/matchRowFixtures";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchRow } from "./index";

describe("MatchRow", () => {
  it("asks its parent to expand it when its chevron is pressed", () => {
    const onToggleExpand = vi.fn();
    renderWithIntl(
      <MatchRow
        match={playedMatch()}
        expanded={false}
        onToggleExpand={onToggleExpand}
      />,
    );

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const chevron = screen.getByRole("button", { expanded: false });
    fireEvent.click(chevron);
    expect(onToggleExpand).toHaveBeenCalledWith(7);
  });

  it("shows the quarter scores from the match once expanded", () => {
    renderWithIntl(
      <MatchRow
        match={playedMatch()}
        expanded={true}
        onToggleExpand={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining("/matches/7"),
    );
  });

  it("has nothing to expand for a forfeit", () => {
    renderWithIntl(
      <MatchRow
        match={playedMatch({ forfeit: true, periodScores: [] })}
        expanded={true}
        onToggleExpand={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks a live match beside its score so far, and only a live one", () => {
    const live = playedMatch({
      status: MatchStatus.LIVE,
      homeTeamScore: 31,
      awayTeamScore: 28,
    });
    const { unmount } = renderWithIntl(
      <MatchRow match={live} expanded={false} onToggleExpand={vi.fn()} />,
    );

    expect(screen.getByText("Live")).toBeVisible();
    expect(screen.getByRole("link")).toHaveTextContent(/31.*28/);
    unmount();

    renderWithIntl(
      <MatchRow
        match={playedMatch()}
        expanded={false}
        onToggleExpand={vi.fn()}
      />,
    );
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
  });

  it("links a scheduled match to its page", () => {
    renderWithIntl(
      <MatchRow
        match={playedMatch({
          status: MatchStatus.SCHEDULED,
          homeTeamScore: null,
          awayTeamScore: null,
          periodScores: [],
        })}
        expanded={false}
        onToggleExpand={vi.fn()}
      />,
    );

    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/\/matches\/\d+$/),
    );
  });

  it("links a failed match to no page", () => {
    renderWithIntl(
      <MatchRow
        match={playedMatch({
          status: MatchStatus.FAILED,
          homeTeamScore: null,
          awayTeamScore: null,
          periodScores: [],
        })}
        expanded={false}
        onToggleExpand={vi.fn()}
      />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
