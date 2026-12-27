// apps/frontend/features/matches/components/detail/match-body/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { request } from "@/shared/api/request";
import { EventType } from "@/shared/constants/eventTypes";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchBody } from ".";

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

const HOME = {
  teamId: 1,
  teamName: "Home Club",
  score: 20,
  players: [],
} as unknown as MatchTeamWithStats;
const AWAY = {
  teamId: 2,
  teamName: "Away Club",
  score: 0,
  players: [],
} as unknown as MatchTeamWithStats;

function renderBody(match: Partial<MatchDetail>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <MatchBody
        match={
          {
            forfeit: false,
            startsAt: "2026-12-05T18:00:00Z",
            ...match,
          } as MatchDetail
        }
        homeTeam={HOME}
        awayTeam={AWAY}
        standings={null}
      />
    </QueryClientProvider>,
  );
}

describe("MatchBody", () => {
  it("explains a forfeit with the recorded score", () => {
    renderBody({ forfeit: true, status: MatchStatus.COMPLETED });

    expect(screen.getByRole("heading", { name: "Forfeit" })).toBeVisible();
    expect(screen.getByText(/Away Club forfeited/)).toHaveTextContent(
      "recorded 20–0 for Home Club",
    );
  });

  it("says a failed match has no result", () => {
    renderBody({ status: MatchStatus.FAILED });

    expect(
      screen.getByRole("heading", { name: "Result unavailable" }),
    ).toBeVisible();
  });

  it("shows a live match's play-by-play, and no stats yet", () => {
    const live = {
      id: 7,
      status: MatchStatus.LIVE,
      matchEvents: [],
      periodScores: [],
    } as unknown as MatchDetail;
    vi.mocked(request).mockResolvedValue(live);

    renderBody(live);

    expect(screen.getByRole("heading", { name: "Play-by-play" })).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "The season so far" }),
    ).not.toBeInTheDocument();
  });

  it("heads a live match's period with the API's score for it so far", () => {
    // One play in Q1 here, worth 2; the API's 18–15 counts all of Q1's.
    const live = {
      id: 7,
      status: MatchStatus.LIVE,
      matchEvents: [eventOf({ type: EventType.MADE_LAYUP, period: 1 })],
      periodScores: [{ period: 1, home: 18, away: 15 }],
    } as unknown as MatchDetail;
    vi.mocked(request).mockResolvedValue(live);

    renderBody(live);

    const q1 = screen.getByRole("region", { name: "Quarter 1" });
    expect(q1).toHaveTextContent(/18.*15/);
  });

  it("says when an upcoming match tips off, even without the standings", () => {
    renderBody({ status: MatchStatus.SCHEDULED });

    expect(
      screen.getByRole("heading", { name: "Upcoming match" }),
    ).toBeVisible();
    expect(screen.getByText(/^Tip-off on/)).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "The season so far" }),
    ).toBeVisible();
  });
});
