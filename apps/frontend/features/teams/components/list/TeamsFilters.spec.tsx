// apps/frontend/features/teams/components/list/TeamsFilters.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTeamsFilterState } from "@/features/teams/hooks/useTeamsFilterState";
import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { TeamsFilters } from "./TeamsFilters";

/**
 * The teams tab's club filter, as a visitor drives it. Everything is real but
 * the backend, which `request` stands in for, and the URL, which Next would
 * own.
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

const CLUBS = [
  { id: 1, name: "Brest Basket" },
  { id: 42, name: "Quimper UJAP" },
];

/** The backend: answers each path the services ask for, as the API would. */
function backend(path: string, options?: RequestOptions): Promise<unknown> {
  if (path === "/leagues" || path === "/committees") return Promise.resolve([]);
  if (path === "/clubs") {
    const { search = "" } = (options?.params ?? {}) as { search?: string };
    const items = CLUBS.filter((c) =>
      c.name.toLowerCase().includes(search.toLowerCase()),
    );
    return Promise.resolve({ items, total: items.length });
  }
  const club = CLUBS.find((c) => path === `/clubs/${c.id}`);
  if (club) return Promise.resolve({ ...club, teams: [] });
  return Promise.reject(new Error(`unexpected request ${path}`));
}

function renderPanel(query = "") {
  act(() => globalThis.history.replaceState(null, "", `/search${query}`));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <TeamsFilterPanel />
    </QueryClientProvider>,
  );
}

/** The query string as an object, so an assertion names what it expects. */
const url = () =>
  Object.fromEntries(new URLSearchParams(globalThis.location.search));

/** The button that shows the chosen club and opens the club search. */
const clubPicker = () => screen.getByRole("button", { name: /^Clubs / });

function TeamsFilterPanel() {
  const { filters, set, reset } = useTeamsFilterState();
  return <TeamsFilters filters={filters} set={set} onReset={reset} />;
}

describe("the teams club filter", () => {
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
    vi.mocked(request).mockImplementation(backend as typeof request);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.mocked(request).mockReset();
  });

  it("names a club the URL gives by id alone", async () => {
    renderPanel("?tab=teams&club=42");

    await waitFor(() => expect(clubPicker()).toHaveTextContent("Quimper UJAP"));
    expect(
      screen.getByRole("button", { name: "Remove Quimper UJAP filter" }),
    ).toBeInTheDocument();
  });

  it("puts only the picked club's id in the URL", async () => {
    const user = userEvent.setup();
    renderPanel("?tab=teams");

    await user.click(clubPicker());
    await user.click(
      await screen.findByRole("option", { name: "Quimper UJAP" }),
    );

    await waitFor(() => expect(url()).toEqual({ tab: "teams", club: "42" }));
    expect(clubPicker()).toHaveTextContent("Quimper UJAP");
  });

  it("clears the club from its chip", async () => {
    const user = userEvent.setup();
    renderPanel("?tab=teams&club=42");

    await user.click(
      await screen.findByRole("button", { name: "Remove Quimper UJAP filter" }),
    );

    expect(url()).toEqual({ tab: "teams" });
  });
});
