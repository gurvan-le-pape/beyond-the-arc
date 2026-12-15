// apps/frontend/features/search/components/search-tabs/SearchTabsResults.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchSearchResults } from "./MatchSearchResults";
import { PlayerSearchResults } from "./PlayerSearchResults";
import { TeamSearchResults } from "./TeamSearchResults";

/**
 * The search page's three tabs, from the query string to the cards. Each tab's
 * URL state, filters panel, list query and cards are real; only the URL, which
 * Next would own, and the backend, which `request` stands in for, are faked.
 */

type ListPath = "/players" | "/teams" | "/matches";

// Next keeps `useSearchParams` in step with `history.replaceState`; so does
// this, so a filter typed in the panel round-trips through the query string.
const URL_CHANGE = "test:urlchange";
vi.mock("next/navigation", async (actual) => ({
  ...(await actual<object>()),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          globalThis.addEventListener(URL_CHANGE, notify);
          return () => globalThis.removeEventListener(URL_CHANGE, notify);
        },
        () => globalThis.location.search,
      ),
    ),
}));

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

const replaceState = globalThis.history.replaceState.bind(globalThis.history);

const PLAYER = {
  id: 1,
  name: "Ana Martin",
  number: 4,
  team: {
    number: 1,
    category: "U18",
    gender: "female",
    club: { id: 3, name: "Lyon Basket", committee: null },
    pool: { championship: { level: "regional" } },
  },
};

const TEAM = {
  id: 7,
  number: 2,
  category: "U18",
  gender: "female",
  club: { id: 3, name: "Lyon Basket", committee: null },
  pool: {
    id: 9,
    letter: "A",
    championship: { level: "regional", division: 1 },
  },
};

const MATCH = {
  id: 42,
  status: "completed",
  forfeit: null,
  startsAt: "2026-11-14T18:00:00Z",
  matchday: 4,
  homeTeam: { id: 7, number: 2, club: { name: "Lyon Basket" } },
  awayTeam: { id: 8, number: 1, club: { name: "Rennes BC" } },
  homeTeamScore: 70,
  awayTeamScore: 64,
  pool: {
    id: 9,
    letter: "A",
    championship: {
      category: "U18",
      gender: "female",
      level: "regional",
      division: 1,
    },
  },
};

const LEAGUES = [
  { id: 2, region: { code: "84", name: "Auvergne-Rhône-Alpes" } },
];

const COMMITTEES = [
  { id: 1, leagueId: 2, department: { code: "69", name: "Rhône" } },
];

/** What each list answers; a test empties one. */
let lists: Record<ListPath, unknown[]>;

function backend(path: string): Promise<unknown> {
  if (path in lists) {
    const items = lists[path as ListPath];
    return Promise.resolve({
      items,
      total: items.length,
      page: 1,
      limit: 50,
      totalPages: 1,
    });
  }
  // The panels drop a league or committee their lookups do not list, so the
  // ones the URL names are listed; other lookups are not what these tests read.
  if (path === "/leagues") return Promise.resolve(LEAGUES);
  if (path === "/committees") return Promise.resolve(COMMITTEES);
  return Promise.resolve([]);
}

/** The params of every request sent to one list endpoint. */
const listRequests = (path: ListPath) =>
  vi
    .mocked(request)
    .mock.calls.filter(([called]) => called === path)
    .map(([, options]) => options?.params);

function visit(query: string, tab: ReactElement) {
  replaceState(null, "", `/en/search${query}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>{tab}</QueryClientProvider>,
  );
}

beforeEach(() => {
  lists = { "/players": [PLAYER], "/teams": [TEAM], "/matches": [MATCH] };
  vi.mocked(request).mockReset();
  vi.mocked(request).mockImplementation(backend as typeof request);
  // Wide enough for the inline filters panel, not the mobile sheet.
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    globalThis.dispatchEvent(new Event(URL_CHANGE));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  replaceState(null, "", "/");
});

describe("search result tabs", () => {
  it.each([
    ["players", <PlayerSearchResults key="p" />, "/players"],
    ["teams", <TeamSearchResults key="t" />, "/teams"],
    ["matches", <MatchSearchResults key="m" />, "/matches"],
  ] as const)(
    "the %s tab prompts for a search and lists nothing before a filter is set",
    async (_, tab, path) => {
      visit("", tab);

      expect(await screen.findByText("Start a search")).toBeInTheDocument();
      expect(listRequests(path)).toEqual([]);
    },
  );

  it("sends the players tab's URL filters, page and size under the API's names, and lists what it finds", async () => {
    visit(
      "?q=ma&club=3&committee=1&league=2&page=2&size=25",
      <PlayerSearchResults />,
    );

    expect(
      await screen.findByRole("link", { name: /Ana Martin/ }),
    ).toHaveAttribute("href", "/en/players/1");
    expect(listRequests("/players")).toEqual([
      expect.objectContaining({
        search: "ma",
        clubId: 3,
        committeeId: 1,
        leagueId: 2,
        page: 2,
        limit: 25,
      }),
    ]);
  });

  it("sends the teams tab's URL filters under the API's names, and lists what it finds", async () => {
    visit(
      "?club=3&number=2&category=U13&gender=female&level=regional&committee=1&league=2&division=4&pool=9",
      <TeamSearchResults />,
    );

    expect(
      await screen.findByRole("link", { name: /Lyon Basket/ }),
    ).toHaveAttribute("href", "/en/teams/7");
    expect(listRequests("/teams")).toEqual([
      expect.objectContaining({
        clubId: 3,
        number: 2,
        category: "U13",
        gender: "female",
        level: "regional",
        committeeId: 1,
        leagueId: 2,
        division: 4,
        poolId: 9,
        page: 1,
        limit: 50,
      }),
    ]);
  });

  it("sends the matches tab's URL filters under the API's names, and lists what it finds", async () => {
    visit("?q=lyon&pool=9&matchday=4", <MatchSearchResults />);

    await waitFor(() =>
      expect(document.querySelector('a[href="/en/matches/42"]')).not.toBeNull(),
    );
    expect(listRequests("/matches")).toEqual([
      expect.objectContaining({ search: "lyon", poolId: 9, matchday: 4 }),
    ]);
  });

  it("says nothing matched, not to search, once a filter finds nothing", async () => {
    lists["/players"] = [];
    visit("?q=zz", <PlayerSearchResults />);

    expect(await screen.findByText("No players found")).toBeInTheDocument();
    expect(screen.queryByText("Start a search")).toBeNull();
  });

  it("searches what is typed in the panel, through the URL", async () => {
    const user = userEvent.setup();
    visit("", <PlayerSearchResults />);

    await user.type(
      await screen.findByRole("searchbox", { name: "Search player" }),
      "ana",
    );

    expect(
      await screen.findByRole(
        "link",
        { name: /Ana Martin/ },
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(globalThis.location.search).toBe("?q=ana");
    expect(listRequests("/players").pop()).toEqual(
      expect.objectContaining({ search: "ana", page: 1 }),
    );
  });
});
