// src/frontend/features/search/components/quick-search/useQuickSearch.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { clubsService } from "@/features/organizations/clubs/api/clubs.service";
import { playersService } from "@/features/players/api/players.service";
import { playersKeys } from "@/features/players/api/playersKeys";
import { teamsService } from "@/features/teams/api/teams.service";
import { teamsKeys } from "@/features/teams/api/teamsKeys";

import { useQuickSearch } from "./useQuickSearch";

vi.mock("@/features/organizations/clubs/api/clubs.service", () => ({
  clubsService: { getAll: vi.fn() },
}));
vi.mock("@/features/teams/api/teams.service", () => ({
  teamsService: { getAll: vi.fn() },
}));
vi.mock("@/features/players/api/players.service", () => ({
  playersService: { search: vi.fn() },
}));

const rows = (prefix: string) =>
  Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `${prefix} ${i}` }));

function page(items: unknown[]) {
  return { items, total: items.length, page: 1, limit: 20, totalPages: 1 };
}

function renderQuickSearch(term: string) {
  const client = new QueryClient();
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useQuickSearch(term), { wrapper }) };
}

describe("useQuickSearch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("runs the three name searches and keeps the first four rows of each", async () => {
    vi.mocked(clubsService.getAll).mockResolvedValue(
      page(rows("Club")) as never,
    );
    vi.mocked(teamsService.getAll).mockResolvedValue(
      page(rows("Team")) as never,
    );
    vi.mocked(playersService.search).mockResolvedValue(rows("Player") as never);

    const { result, client } = renderQuickSearch("asvel");

    await waitFor(() => expect(result.current.players).toHaveLength(4));
    expect(result.current.clubs.map((club) => club.name)).toEqual([
      "Club 0",
      "Club 1",
      "Club 2",
      "Club 3",
    ]);
    expect(result.current.teams).toHaveLength(4);
    expect(teamsService.getAll).toHaveBeenCalledWith(
      { search: "asvel", limit: 20, page: 1 },
      expect.any(AbortSignal),
    );
    // Shared with the autocompletes: the same term reuses the same entry.
    expect(client.getQueryData(playersKeys.search("asvel"))).toHaveLength(6);
    expect(client.getQueryData(teamsKeys.search("asvel"))).toBeDefined();
  });

  it("sends nothing for a one-character term", () => {
    const { result } = renderQuickSearch("a");

    expect(result.current.enabled).toBe(false);
    expect(playersService.search).not.toHaveBeenCalled();
  });
});
