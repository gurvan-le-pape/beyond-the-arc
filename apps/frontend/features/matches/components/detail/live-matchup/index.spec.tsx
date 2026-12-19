// apps/frontend/features/matches/components/detail/live-matchup/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import type { MatchTeam } from "@/features/matches/types/MatchTeam";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { request } from "@/shared/api/request";
import { EventType } from "@/shared/constants/eventTypes";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { Role } from "@/shared/constants/roles";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { LiveMatchup } from ".";

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

const refresh = vi.fn();
vi.mock("@/navigation", async (actual) => ({
  ...(await actual<object>()),
  useRouter: () => ({ refresh }),
}));

const HOME: MatchTeam = {
  teamId: 1,
  teamName: "Home Club",
  clubId: 1,
  clubName: "Home",
  score: null,
};
const AWAY: MatchTeam = {
  teamId: 2,
  teamName: "Away Club",
  clubId: 2,
  clubName: "Away",
  score: null,
};

// The last plays of Q2 so far, the clock at 1:21. The score is the API's
// (SO_FAR), which in a real match covers every play from tip-off: these few
// add up to 3–2, so a page summing them would show that instead.
const SO_FAR = { homeTeamScore: 31, awayTeamScore: 28 };
const SECOND_QUARTER = [
  basket(1, EventType.MADE_LAYUP, 1, 400),
  basket(2, EventType.MADE_DUNK, 2, 200),
  basket(1, EventType.FREE_THROW_MADE, 2, 81),
];

function basket(
  teamId: number,
  type: string,
  period: number,
  secondsLeft: number,
): MatchEvent {
  return {
    ...eventOf({
      type,
      period,
      players: [{ role: Role.SHOOTER, id: teamId * 10, teamId }],
    }),
    secondsLeft,
  };
}

function match(overrides: Partial<MatchDetail>): MatchDetail {
  return {
    id: 7,
    status: MatchStatus.LIVE,
    homeTeamScore: null,
    awayTeamScore: null,
    matchEvents: [],
    ...overrides,
  } as MatchDetail;
}

function renderLive(initial: MatchDetail) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <LiveMatchup initialMatch={initial} homeTeam={HOME} awayTeam={AWAY} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(request).mockReset();
});

describe("LiveMatchup", () => {
  it("shows the API's score so far and the latest event's clock", () => {
    const initial = match({ ...SO_FAR, matchEvents: SECOND_QUARTER });
    vi.mocked(request).mockResolvedValue(initial);

    renderLive(initial);

    expect(document.body).toHaveTextContent("31–28");
    expect(screen.getByText("Q2 · 1:21")).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("follows the match: the copy it fetches replaces the server's", async () => {
    vi.mocked(request).mockResolvedValue(
      match({
        homeTeamScore: 31,
        awayTeamScore: 30,
        matchEvents: [
          ...SECOND_QUARTER,
          basket(2, EventType.MADE_DUNK, 2, 10),
          eventOf({ type: EventType.QUARTER_END, period: 2 }),
        ],
      }),
    );

    renderLive(match({ ...SO_FAR, matchEvents: SECOND_QUARTER }));

    expect(await screen.findByText("Half-time")).toBeVisible();
    expect(document.body).toHaveTextContent("31–30");
    expect(request).toHaveBeenCalledWith("/matches/7", expect.anything());
  });

  it("says the updates are paused when a poll fails, and keeps the latest copy", async () => {
    vi.mocked(request).mockRejectedValue(new Error("network"));

    renderLive(match({ ...SO_FAR, matchEvents: SECOND_QUARTER }));

    expect(
      await screen.findByText("Updates paused, trying again"),
    ).toBeVisible();
    expect(screen.getByText("Q2 · 1:21")).toBeVisible();
    expect(document.body).toHaveTextContent("31–28");
  });

  it("shows the final score at the whistle and asks the server for the finished page", async () => {
    vi.mocked(request).mockResolvedValue(
      match({
        status: MatchStatus.COMPLETED,
        homeTeamScore: 71,
        awayTeamScore: 64,
        matchEvents: SECOND_QUARTER,
      }),
    );

    renderLive(match({ ...SO_FAR, matchEvents: SECOND_QUARTER }));

    expect(await screen.findByText("Final")).toBeVisible();
    expect(document.body).toHaveTextContent("71–64");
    expect(screen.queryByText("Q2 · 1:21")).not.toBeInTheDocument();
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
