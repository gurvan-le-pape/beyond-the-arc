// src/frontend/features/matches/components/list/matches-filters/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import { useMatchesFilterState } from "@/features/matches/hooks/useMatchesFilterState";
import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";
import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchesFilters } from ".";

/**
 * The matches search tab's filter chain, as a visitor drives it: level, then
 * league, then division, pool and matchday. Everything is real — the URL
 * state and its cascades, the option hooks, the panel — but the backend, which
 * `request` stands in for, and the URL, which Next would own.
 */

type RequestOptions = Parameters<typeof request>[1];

// Next keeps `useSearchParams` in step with `history.replaceState`; so does
// this, so a pick round-trips through the real query string.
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

const ARA = 1;
const BRETAGNE = 2;

const LEAGUES = [
  { id: ARA, region: { code: "84", name: "Auvergne-Rhône-Alpes" } },
  { id: BRETAGNE, region: { code: "53", name: "Bretagne" } },
] as League[];

const COMMITTEES = [
  { id: 10, leagueId: ARA, department: { code: "69", name: "Rhône" } },
] as Committee[];

/** Auvergne-Rhône-Alpes' regional championships, out of order on purpose. */
const ARA_CHAMPIONSHIPS = [
  {
    id: 100,
    division: 2,
    category: "U13",
    gender: "male",
    pools: [
      { id: 1001, letter: "B", nbMatchdays: 10 },
      { id: 1000, letter: "A", nbMatchdays: 14 },
    ],
  },
  {
    id: 101,
    division: 1,
    category: "U13",
    gender: "male",
    pools: [{ id: 1010, letter: "A", nbMatchdays: 18 }],
  },
  {
    id: 102,
    division: 1,
    category: "U13",
    gender: "female",
    pools: [
      { id: 1021, letter: "B", nbMatchdays: 6 },
      { id: 1020, letter: "A", nbMatchdays: 6 },
    ],
  },
] as Championship[];

const BRETAGNE_CHAMPIONSHIPS = [
  {
    id: 200,
    division: 3,
    category: "U13",
    gender: "female",
    pools: [{ id: 2000, letter: "A", nbMatchdays: 8 }],
  },
] as Championship[];

/** The backend: answers each path the services ask for, as the API would. */
function backend(path: string, options?: RequestOptions): Promise<unknown> {
  switch (path) {
    case "/leagues":
      return Promise.resolve(LEAGUES);
    case "/committees":
      return Promise.resolve(COMMITTEES);
    case "/championships": {
      const { level, leagueId } = (options?.params ?? {}) as {
        level?: string;
        leagueId?: number;
      };
      const items =
        level === "regional" && leagueId === ARA
          ? ARA_CHAMPIONSHIPS
          : level === "regional" && leagueId === BRETAGNE
            ? BRETAGNE_CHAMPIONSHIPS
            : [];
      return Promise.resolve({ items, total: items.length });
    }
    default:
      return Promise.reject(new Error(`unexpected request ${path}`));
  }
}

/** Makes `request` answer through `answer`, as the backend under test does. */
function serve(
  answer: (path: string, options?: RequestOptions) => Promise<unknown>,
) {
  vi.mocked(request).mockImplementation(answer as typeof request);
}

const championshipRequests = () =>
  vi
    .mocked(request)
    .mock.calls.filter(([path]) => path === "/championships")
    .map(([, options]) => options?.params);

function renderPanel(query = "") {
  act(() => globalThis.history.replaceState(null, "", `/search${query}`));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <MatchesFilterPanel />
    </QueryClientProvider>,
  );
}

/** The query string as an object, so an assertion names what it expects. */
const url = () =>
  Object.fromEntries(new URLSearchParams(globalThis.location.search));

/** A select's trigger, named by its current value then its label. */
const picker = (label: string) =>
  screen.getByRole("button", { name: new RegExp(` ${label}$`) });

async function pick(name: string, option: string) {
  const user = userEvent.setup();
  await user.click(picker(name));
  await user.click(screen.getByRole("option", { name: option }));
}

async function optionsOf(name: string) {
  const user = userEvent.setup();
  await user.click(picker(name));
  const names = within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .map((option) => option.textContent);
  await user.keyboard("{Escape}");
  return names;
}

function MatchesFilterPanel() {
  const { filters, set, reset } = useMatchesFilterState();
  return <MatchesFilters filters={filters} set={set} onReset={reset} />;
}

describe("the matches filter chain", () => {
  beforeEach(() => {
    // Wide enough for the inline panel, not the mobile sheet.
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    vi.spyOn(globalThis.history, "replaceState").mockImplementation(
      (...args) => {
        replaceState(...args);
        globalThis.dispatchEvent(new Event(URL_CHANGE));
      },
    );
    serve(backend);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.mocked(request).mockReset();
  });

  it("asks for championships only once a level and its league are chosen", async () => {
    renderPanel();
    expect(picker("Divisions")).toHaveTextContent("Select a level first");

    await pick("Levels", "Regional");
    expect(picker("Divisions")).toHaveTextContent("Select a level first");

    await pick("Leagues", "Auvergne-Rhône-Alpes");
    await waitFor(() =>
      expect(picker("Divisions")).toHaveTextContent("Select a division"),
    );
    expect(championshipRequests()).toEqual([
      expect.objectContaining({ level: "regional", leagueId: ARA }),
    ]);
    expect(await optionsOf("Divisions")).toEqual([
      "Select a division",
      "Division 1",
      "Division 2",
    ]);
  });

  it("offers the pools of the one championship the division, category and gender name", async () => {
    renderPanel("?level=regional&league=1&division=1&category=U13");
    await waitFor(() =>
      expect(picker("Pools")).toHaveTextContent(
        "Select a category and gender first",
      ),
    );

    await pick("Genders", "Women");
    await waitFor(() => expect(picker("Pools")).toHaveTextContent("All pools"));
    expect(await optionsOf("Pools")).toEqual(["All pools", "Pool A", "Pool B"]);

    await pick("Genders", "Men");
    expect(await optionsOf("Pools")).toEqual(["All pools", "Pool A"]);
  });

  it("offers as many matchdays as the chosen pool has", async () => {
    renderPanel(
      "?level=regional&league=1&division=1&category=U13&gender=female&pool=1020",
    );
    await waitFor(() =>
      expect(picker("Matchday")).toHaveTextContent("All matchdays"),
    );
    expect(await optionsOf("Matchday")).toEqual([
      "All matchdays",
      "R1",
      "R2",
      "R3",
      "R4",
      "R5",
      "R6",
    ]);
  });

  it("clears the division, pool and matchday chosen under another league", async () => {
    renderPanel(
      "?level=regional&league=1&division=1&category=U13&gender=female&pool=1020&matchday=4",
    );
    await waitFor(() => expect(picker("Matchday")).toHaveTextContent("R4"));

    await pick("Leagues", "Bretagne");
    expect(url()).toEqual({
      level: "regional",
      league: String(BRETAGNE),
      category: "U13",
      gender: "female",
    });
    await waitFor(() =>
      expect(picker("Divisions")).toHaveTextContent("Select a division"),
    );
    expect(await optionsOf("Divisions")).toEqual([
      "Select a division",
      "Division 3",
    ]);
  });

  it("clears the pool and matchday, not the division, when the gender changes", async () => {
    renderPanel(
      "?level=regional&league=1&division=1&category=U13&gender=female&pool=1020&matchday=4",
    );
    await waitFor(() => expect(picker("Matchday")).toHaveTextContent("R4"));

    await pick("Genders", "Men");
    expect(url()).toEqual({
      level: "regional",
      league: String(ARA),
      division: "1",
      category: "U13",
      gender: "male",
    });
  });

  it("names each active filter in words, and removing one clears what depends on it", async () => {
    renderPanel(
      "?level=regional&league=1&division=1&category=U13&gender=female&pool=1020&matchday=4",
    );
    const remove = (label: string) =>
      screen.getByRole("button", { name: `Remove ${label} filter` });
    await waitFor(() => expect(remove("Pool A")).toBeInTheDocument());
    expect(remove("Auvergne-Rhône-Alpes")).toBeInTheDocument();
    expect(remove("Division 1")).toBeInTheDocument();
    expect(remove("R4")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(remove("Pool A"));
    expect(url()).toEqual({
      level: "regional",
      league: String(ARA),
      division: "1",
      category: "U13",
      gender: "female",
    });

    await user.click(remove("Auvergne-Rhône-Alpes"));
    expect(url()).toEqual({
      level: "regional",
      category: "U13",
      gender: "female",
    });
  });

  it("drops a league no list offers, but only once the list has loaded", async () => {
    let answerLeagues: (leagues: League[]) => void = () => undefined;
    serve((path, options) =>
      path === "/leagues"
        ? new Promise<League[]>((resolve) => {
            answerLeagues = resolve;
          })
        : backend(path, options),
    );

    renderPanel("?level=regional&league=999");
    await waitFor(() =>
      expect(vi.mocked(request)).toHaveBeenCalledWith(
        "/leagues",
        expect.anything(),
      ),
    );
    expect(url()).toEqual({ level: "regional", league: "999" });

    act(() => answerLeagues(LEAGUES));
    await waitFor(() => expect(url()).toEqual({ level: "regional" }));
  });

  it("says the championships failed to load, rather than showing no division, and retries", async () => {
    serve((path, options) =>
      path === "/championships"
        ? Promise.reject(new Error("backend down"))
        : backend(path, options),
    );

    renderPanel("?level=regional&league=1");
    expect(
      await screen.findByText("Failed to fetch championships."),
    ).toBeInTheDocument();

    serve(backend);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(
        screen.queryByText("Failed to fetch championships."),
      ).not.toBeInTheDocument(),
    );
    expect(await optionsOf("Divisions")).toEqual([
      "Select a division",
      "Division 1",
      "Division 2",
    ]);
  });
});
