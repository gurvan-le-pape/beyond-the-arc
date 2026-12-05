// src/frontend/features/search/components/search-tabs/SearchTabsResults.spec.tsx
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useMatches } from "@/features/matches/api/useMatches";
import { usePlayers } from "@/features/players/api/usePlayers";
import { useTeams } from "@/features/teams/api/useTeams";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchSearchResults } from "./MatchSearchResults";
import { PlayerSearchResults } from "./PlayerSearchResults";
import { TeamSearchResults } from "./TeamSearchResults";

// Each tab's URL state, its list query and its filters panel are stubbed; the
// URL-to-API mapping is the real one.
const { filters, state, idle } = vi.hoisted(() => {
  const filters = { current: {} as Record<string, unknown> };
  return {
    filters,
    state: () => ({
      filters: filters.current,
      set: () => undefined,
      page: 1,
      pageSize: 50,
      setPage: () => undefined,
      setPageSize: () => undefined,
      reset: () => undefined,
    }),
    idle: () => ({
      data: undefined,
      isLoading: false,
      error: null,
      refetch: () => undefined,
    }),
  };
});

vi.mock("@/features/players/hooks/usePlayersFilterState", async (actual) => ({
  ...(await actual<object>()),
  usePlayersFilterState: () => state(),
}));
vi.mock("@/features/teams/hooks/useTeamsFilterState", async (actual) => ({
  ...(await actual<object>()),
  useTeamsFilterState: () => state(),
}));
vi.mock("@/features/matches/hooks/useMatchesFilterState", async (actual) => ({
  ...(await actual<object>()),
  useMatchesFilterState: () => state(),
}));
vi.mock("@/features/players/api/usePlayers", () => ({
  usePlayers: vi.fn(idle),
}));
vi.mock("@/features/teams/api/useTeams", () => ({ useTeams: vi.fn(idle) }));
vi.mock("@/features/matches/api/useMatches", () => ({
  useMatches: vi.fn(idle),
}));
vi.mock("@/features/players/components/list/PlayersFilters", () => ({
  PlayersFilters: () => null,
}));
vi.mock("@/features/players/components/list/PlayerCard", () => ({
  PlayerCard: ({ player }: { player: { id: number } }) => (
    <p>player card {player.id}</p>
  ),
}));
vi.mock("@/features/teams/components/list/TeamsFilters", () => ({
  TeamsFilters: () => null,
}));
vi.mock("@/features/teams/components/list/TeamCard", () => ({
  TeamCard: ({ team }: { team: { id: number } }) => (
    <p>team card {team.id}</p>
  ),
}));
vi.mock("@/features/matches/components/list/matches-filters", () => ({
  MatchesFilters: () => null,
}));
vi.mock("@/features/matches/components/list/MatchesCard", () => ({
  MatchesCard: ({ match }: { match: { id: number } }) => (
    <p>match card {match.id}</p>
  ),
}));

describe("search result tabs", () => {
  beforeEach(() => {
    filters.current = {};
    vi.clearAllMocks();
  });

  it("each prompts for a search before any filter is set", () => {
    renderWithIntl(<PlayerSearchResults />);
    renderWithIntl(<TeamSearchResults />);
    renderWithIntl(<MatchSearchResults />);
    expect(screen.getAllByText("Start a search")).toHaveLength(3);
  });

  it("sends the players tab's URL filters under the API's names", () => {
    filters.current = { q: "ma", club: 3, committee: 1, league: 2 };
    renderWithIntl(<PlayerSearchResults />);
    expect(usePlayers).toHaveBeenCalledWith(
      expect.objectContaining({
        search: "ma",
        clubId: 3,
        committeeId: 1,
        leagueId: 2,
        page: 1,
        limit: 50,
      }),
      { enabled: true },
    );
  });

  it("sends the teams tab's URL filters under the API's names", () => {
    filters.current = { club: 3, pool: 9 };
    renderWithIntl(<TeamSearchResults />);
    expect(useTeams).toHaveBeenCalledWith(
      expect.objectContaining({ clubId: 3, poolId: 9 }),
      { enabled: true },
    );
  });

  it("sends the matches tab's URL filters under the API's names", () => {
    filters.current = { q: "lyon", pool: 9, matchday: 4 };
    renderWithIntl(<MatchSearchResults />);
    expect(useMatches).toHaveBeenCalledWith(
      expect.objectContaining({ search: "lyon", poolId: 9, matchday: 4 }),
      { enabled: true },
    );
  });

  it("renders a card per item each tab finds", () => {
    filters.current = { q: "ma" };
    const found = (items: { id: number }[]) => ({
      data: { items, total: items.length, page: 1, limit: 50, totalPages: 1 },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(usePlayers).mockReturnValueOnce(
      found([{ id: 1 }, { id: 2 }]) as never,
    );
    vi.mocked(useTeams).mockReturnValueOnce(found([{ id: 3 }]) as never);
    vi.mocked(useMatches).mockReturnValueOnce(found([{ id: 4 }]) as never);
    renderWithIntl(<PlayerSearchResults />);
    renderWithIntl(<TeamSearchResults />);
    renderWithIntl(<MatchSearchResults />);
    expect(
      screen.getAllByText(/card \d/).map((card) => card.textContent),
    ).toEqual([
      "player card 1",
      "player card 2",
      "team card 3",
      "match card 4",
    ]);
  });
});
