// apps/frontend/features/competitions/championships/components/list/championships-overview/ChampionshipsOverview.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";
import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { ChampionshipsOverview } from "./index";

/**
 * The departmental championships tab as a visitor drives it: pick a committee,
 * read its championships, go back. Everything is real but the backend, which
 * `request` stands in for, and the URL, which Next would own.
 */

type RequestOptions = Parameters<typeof request>[1];
type Answer = (path: string, options?: RequestOptions) => Promise<unknown>;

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
const AIN = 11;

const LEAGUES = [
  { id: ARA, region: { code: "84", name: "Auvergne-Rhône-Alpes" } },
] as League[];

const COMMITTEES = [
  { id: 10, leagueId: ARA, department: { code: "69", name: "Rhône" } },
  { id: AIN, leagueId: ARA, department: { code: "01", name: "Ain" } },
] as Committee[];

const AIN_CHAMPIONSHIPS = [
  {
    id: 300,
    division: 1,
    category: "U13",
    gender: "female",
    pools: [{ id: 3000, letter: "A", nbMatchdays: 7 }],
  },
] as Championship[];

/** The backend, as the API answers each path the services ask for. */
const backend: Answer = (path, options) => {
  switch (path) {
    case "/leagues":
      return Promise.resolve(LEAGUES);
    case "/committees":
      return Promise.resolve(COMMITTEES);
    case "/championships": {
      const { committeeId } = (options?.params ?? {}) as {
        committeeId?: number;
      };
      const items = committeeId === AIN ? AIN_CHAMPIONSHIPS : [];
      return Promise.resolve({ items, total: items.length });
    }
    default:
      return Promise.reject(new Error(`unexpected request ${path}`));
  }
};

function serve(answer: Answer) {
  vi.mocked(request).mockImplementation(answer as typeof request);
}

const championshipRequests = () =>
  vi
    .mocked(request)
    .mock.calls.filter(([path]) => path === "/championships")
    .map(([, options]) => options?.params);

/** The query string as an object, so an assertion names what it expects. */
const url = () =>
  Object.fromEntries(new URLSearchParams(globalThis.location.search));

function renderTab(query = "") {
  act(() =>
    globalThis.history.replaceState(null, "", `/championships${query}`),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <ChampionshipsOverview level="departmental" />
    </QueryClientProvider>,
  );
}

describe("the departmental championships tab", () => {
  beforeEach(() => {
    vi.mocked(request).mockReset();
    serve(backend);
    vi.spyOn(globalThis.history, "replaceState").mockImplementation(
      (...args) => {
        replaceState(...args);
        globalThis.dispatchEvent(new Event(URL_CHANGE));
      },
    );
  });

  it("shows a spinner, not an empty list, until the committees come", async () => {
    let answerCommittees: (committees: Committee[]) => void = () => {};
    serve((path, options) =>
      path === "/committees"
        ? new Promise((resolve) => {
            answerCommittees = resolve;
          })
        : backend(path, options),
    );
    renderTab();

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Ain/ })).not.toBeInTheDocument();

    act(() => answerCommittees(COMMITTEES));
    expect(
      await screen.findByRole("link", { name: /Ain/ }),
    ).toBeInTheDocument();
  });

  it("opens a committee picked from the list on its championships, and names it in the URL", async () => {
    const user = userEvent.setup();
    renderTab();

    await user.click(await screen.findByRole("link", { name: /Ain/ }));

    expect(url()).toEqual({ committee: String(AIN) });
    expect(
      await screen.findByRole("heading", { name: "1 · Ain", level: 2 }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(championshipRequests()).toContainEqual(
        expect.objectContaining({ level: "departmental", committeeId: AIN }),
      ),
    );
  });

  it("opens straight on the committee a link or a reload names, and goes back to the list", async () => {
    const user = userEvent.setup();
    renderTab(`?committee=${AIN}`);

    expect(
      await screen.findByRole("heading", { name: "1 · Ain", level: 2 }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All committees" }));

    expect(url()).toEqual({});
    expect(
      await screen.findByRole("link", { name: /Rhône/ }),
    ).toBeInTheDocument();
  });

  it("offers a retry when the committees fail, and lists them once it succeeds", async () => {
    const user = userEvent.setup();
    serve((path, options) =>
      path === "/committees"
        ? Promise.reject(new Error("backend down"))
        : backend(path, options),
    );
    renderTab();

    const retry = await screen.findByRole("button", { name: /retry|again/i });
    serve(backend);
    await user.click(retry);

    expect(
      await screen.findByRole("link", { name: /Ain/ }),
    ).toBeInTheDocument();
  });
});
