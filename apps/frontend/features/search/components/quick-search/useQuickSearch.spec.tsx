// apps/frontend/features/search/components/quick-search/useQuickSearch.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";
import { SEARCH_DEBOUNCE_MS } from "@/shared/hooks/useDebounce";

import { useQuickSearch } from "./useQuickSearch";

/**
 * The quick search's three name searches, through the real queries: only the
 * backend, which `request` stands in for, is faked, so the requests it sends
 * can be counted.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type Group = "/clubs" | "/teams" | "/players";
type Answer = () => Promise<unknown>;

/** What each group answers next; a test swaps one out. */
let answers: Record<Group, Answer>;

/** Six rows per group: more than the four a group shows. */
const rows = (prefix: string) =>
  Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `${prefix} ${i}` }));

const page = (items: unknown[]) => ({ items, total: items.length });

beforeEach(() => {
  vi.mocked(request).mockReset();
  answers = {
    "/clubs": () => Promise.resolve(page(rows("Club"))),
    "/teams": () => Promise.resolve(page(rows("Team"))),
    "/players": () => Promise.resolve(page(rows("Player"))),
  };
  vi.mocked(request).mockImplementation((path) =>
    path in answers
      ? (answers[path as Group]() as never)
      : Promise.reject(new Error(`unexpected request ${path}`)),
  );
});

const requestsTo = (path: Group) =>
  vi.mocked(request).mock.calls.filter(([called]) => called === path);

function failing(): Promise<unknown> {
  return Promise.reject(new Error("backend down"));
}

function renderInOneClient<T>(hook: () => T) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(hook, {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("useQuickSearch", () => {
  it("sends the trimmed term to the three searches and keeps four rows of each", async () => {
    const { result } = renderInOneClient(() => useQuickSearch("  asvel "));

    await waitFor(() => expect(result.current.players).toHaveLength(4));
    expect(result.current.query).toBe("asvel");
    expect(result.current.clubs.map((club) => club.name)).toEqual([
      "Club 0",
      "Club 1",
      "Club 2",
      "Club 3",
    ]);
    expect(result.current.teams).toHaveLength(4);
    for (const path of ["/clubs", "/teams", "/players"] as const) {
      expect(requestsTo(path)).toEqual([
        [
          path,
          expect.objectContaining({
            params: expect.objectContaining({ search: "asvel" }),
          }),
        ],
      ]);
    }
  });

  it("sends nothing for a one-character term", async () => {
    const { result } = renderInOneClient(() => useQuickSearch("a"));

    await new Promise((resolve) =>
      setTimeout(resolve, SEARCH_DEBOUNCE_MS + 50),
    );

    expect(result.current.enabled).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it("shows the groups that answered when one fails, and is not in error", async () => {
    answers["/teams"] = failing;
    const { result } = renderInOneClient(() => useQuickSearch("asvel"));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.clubs).toHaveLength(4);
    expect(result.current.teams).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it("is in error only once all three searches fail", async () => {
    answers = { "/clubs": failing, "/teams": failing, "/players": failing };
    const { result } = renderInOneClient(() => useQuickSearch("asvel"));

    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it("is loading while any search is still out", async () => {
    answers["/players"] = () => new Promise(() => {});
    const { result } = renderInOneClient(() => useQuickSearch("asvel"));

    await waitFor(() => expect(result.current.clubs).toHaveLength(4));
    expect(result.current.isLoading).toBe(true);
  });
});
