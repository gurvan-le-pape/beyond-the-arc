// apps/frontend/features/matches/components/detail/match-body/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { request } from "@/shared/api/request";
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
} as MatchTeamWithStats;
const AWAY = {
  teamId: 2,
  teamName: "Away Club",
  score: 0,
} as MatchTeamWithStats;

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
    } as unknown as MatchDetail;
    vi.mocked(request).mockResolvedValue(live);

    renderBody(live);

    expect(screen.getByRole("heading", { name: "Play-by-play" })).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("says when an upcoming match tips off", () => {
    renderBody({ status: MatchStatus.SCHEDULED });

    expect(
      screen.getByRole("heading", { name: "Upcoming match" }),
    ).toBeVisible();
    expect(screen.getByText(/^Tip-off on/)).toBeVisible();
  });
});
