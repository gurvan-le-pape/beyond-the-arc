// apps/frontend/features/matches/components/list/match-day/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchDay } from "./index";

/**
 * The day page, from the query string to the championship sections. The URL
 * state, the queries and the sections are real; only the URL, which Next would
 * own, the backend, which `request` stands in for, and the clock are faked.
 */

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

/** 23:30 UTC on the 19th: already the 20th in Paris. */
const NOW = new Date("2026-12-19T23:30:00Z");

const GROUPS = [
  {
    championship: {
      id: 7,
      category: "Seniors",
      gender: "male",
      level: "regional",
      division: 1,
      seasonYear: "2026-2027",
      regionName: "Bretagne",
      departmentName: null,
    },
    matches: [match(1, "live", [31, 28]), match(2, "scheduled", null)],
  },
  {
    championship: {
      id: 9,
      category: "U18",
      gender: "female",
      level: "departmental",
      division: 2,
      seasonYear: "2026-2027",
      regionName: "Bretagne",
      departmentName: "Finistère",
    },
    matches: [match(3, "completed", [64, 70])],
  },
];

/** What the day endpoint answers; a test empties it. */
let groups: unknown[];

function match(id: number, status: string, scores: [number, number] | null) {
  return {
    id,
    status,
    forfeit: null,
    overtime: false,
    startsAt: "2026-12-20T13:00:00Z",
    matchday: 5,
    homeTeam: {
      id: id * 10,
      number: 1,
      club: { id: 1, name: "Lyon Basket" },
      players: [],
    },
    awayTeam: {
      id: id * 10 + 1,
      number: 1,
      club: { id: 2, name: "Rennes BC" },
      players: [],
    },
    homeTeamScore: scores?.[0] ?? null,
    awayTeamScore: scores?.[1] ?? null,
    periodScores: [],
  };
}

function backend(path: string): Promise<unknown> {
  if (path === "/matches/by-championship") {
    return Promise.resolve({
      items: groups,
      total: groups.length,
      page: 1,
      limit: 25,
      totalPages: 1,
    });
  }
  // The panel drops a committee its lookup does not list.
  if (path === "/committees") {
    return Promise.resolve([
      { id: 1, leagueId: 2, department: { code: "29", name: "Finistère" } },
    ]);
  }
  if (path === "/matches/days") {
    return Promise.resolve({ previous: "2026-12-13", next: "2026-12-26" });
  }
  return Promise.resolve([]);
}

const dayRequests = () =>
  vi
    .mocked(request)
    .mock.calls.filter(([called]) => called === "/matches/by-championship")
    .map(([, options]) => options?.params);

function visit(query: string) {
  replaceState(null, "", `/en/live${query}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <MatchDay />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  groups = GROUPS;
  vi.mocked(request).mockReset();
  vi.mocked(request).mockImplementation(backend as typeof request);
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  replaceState(null, "", "/");
});

describe("MatchDay", () => {
  it("asks for today in the competition's zone, a page of 25 championships, and shows each with its matches", async () => {
    visit("");

    const regional = await screen.findByRole("region", { name: "Bretagne" });
    expect(dayRequests()).toEqual([
      expect.objectContaining({ date: "2026-12-20", page: 1, limit: 25 }),
    ]);
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(
      within(regional).getByRole("link", { name: "Bretagne" }),
    ).toHaveAttribute("href", "/en/championships/7");
    // The championship is marked live, and so is its live match.
    expect(within(regional).getAllByText("Live")).toHaveLength(2);
    expect(within(regional).getByText("31")).toBeInTheDocument();

    const departmental = screen.getByRole("region", { name: "Finistère" });
    expect(within(departmental).queryByText("Live")).not.toBeInTheDocument();
  });

  it("sends the URL's day and filters under the API's names", async () => {
    visit(
      "?date=2026-12-13&level=departmental&committee=1&category=U18&gender=female&page=2",
    );

    await screen.findByRole("region", { name: "Bretagne" });
    expect(dayRequests()).toEqual([
      expect.objectContaining({
        date: "2026-12-13",
        level: "departmental",
        committeeId: 1,
        // A committee is not a league: the two are separate filters.
        leagueId: undefined,
        category: "U18",
        gender: "female",
        page: 2,
      }),
    ]);
    expect(screen.getByText("Match day")).toBeInTheDocument();
  });

  it("steps to the next match day, and back to today without a date in the URL", async () => {
    const user = userEvent.setup();
    visit("");

    await user.click(
      await screen.findByRole("button", {
        name: /^Next match day, Sat, Dec 26/,
      }),
    );
    await waitFor(() =>
      expect(globalThis.location.search).toBe("?date=2026-12-26"),
    );
    expect(dayRequests()).toContainEqual(
      expect.objectContaining({ date: "2026-12-26" }),
    );

    await user.click(screen.getByRole("button", { name: "Back to today" }));
    await waitFor(() => expect(globalThis.location.search).toBe(""));
  });

  it("says a day has no matches, with the nearest match days still a button away", async () => {
    groups = [];
    visit("?date=2026-12-16");

    expect(
      await screen.findByText("No matches on this day"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", {
        name: /^Previous match day, Sun, Dec 13/,
      }),
    ).toBeEnabled();
  });
});
