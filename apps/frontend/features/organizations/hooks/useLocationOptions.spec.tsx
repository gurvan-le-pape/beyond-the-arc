// apps/frontend/features/organizations/hooks/useLocationOptions.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";

import { useLocationOptions } from "./useLocationOptions";

/**
 * The location filters' options, from the real league and committee lookups:
 * only the backend, which `request` stands in for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type Answer = () => Promise<unknown>;

const COMMITTEES = [
  { id: 1, leagueId: 7, department: { code: "69", name: "Rhône" } },
  { id: 2, leagueId: 3, department: { code: "035", name: "Ille-et-Vilaine" } },
  { id: 3, leagueId: 7, department: { code: "01", name: "Ain" } },
];

const LEAGUES = [
  { id: 7, name: "LIGUE AURA", region: { name: "Auvergne-Rhône-Alpes" } },
  { id: 9, name: "LIGUE IDF", region: { name: "Île-de-France" } },
  { id: 3, name: "LIGUE BRETAGNE", region: { name: "Bretagne" } },
];

/** What each lookup answers next; a test swaps one out. */
let answers: Record<"/leagues" | "/committees", Answer>;

beforeEach(() => {
  vi.mocked(request).mockReset();
  answers = {
    "/leagues": () => Promise.resolve(LEAGUES),
    "/committees": () => Promise.resolve(COMMITTEES),
  };
  vi.mocked(request).mockImplementation((path) =>
    path in answers
      ? (answers[path as keyof typeof answers]() as never)
      : Promise.reject(new Error(`unexpected request ${path}`)),
  );
});

const requestsFor = (path: string) =>
  vi.mocked(request).mock.calls.filter(([called]) => called === path).length;

function renderOptions(params?: { leagueId?: number }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useLocationOptions(params), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("useLocationOptions", () => {
  it("names each option by its place, leagues alphabetically, committees by department", async () => {
    const { result } = renderOptions();

    await waitFor(() =>
      expect(
        result.current.committeesLoaded && result.current.leaguesLoaded,
      ).toBe(true),
    );
    expect(result.current.leagues.map((l) => l.name)).toEqual([
      "Auvergne-Rhône-Alpes",
      "Bretagne",
      "Île-de-France",
    ]);
    expect(result.current.committees.map((c) => c.name)).toEqual([
      "1 · Ain",
      "35 · Ille-et-Vilaine",
      "69 · Rhône",
    ]);
  });

  it("keeps only the given league's committees", async () => {
    const { result } = renderOptions({ leagueId: 7 });

    await waitFor(() =>
      expect(result.current.committees.map((c) => c.id)).toEqual([3, 1]),
    );
  });

  it("reports the committees' failure over the leagues'", async () => {
    answers["/committees"] = () => Promise.reject(new Error("committees down"));
    answers["/leagues"] = () => Promise.reject(new Error("leagues down"));
    const { result } = renderOptions();

    await waitFor(() =>
      expect(result.current.error?.message).toBe("committees down"),
    );
  });

  it("retries only the lookup that failed, and clears the error once it answers", async () => {
    answers["/committees"] = () => Promise.reject(new Error("committees down"));
    const { result } = renderOptions();
    await waitFor(() => expect(result.current.error).not.toBeNull());
    await waitFor(() => expect(result.current.leaguesLoaded).toBe(true));

    answers["/committees"] = () => Promise.resolve(COMMITTEES);
    await act(async () => {
      await result.current.retry();
    });

    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.committees).toHaveLength(3);
    expect(requestsFor("/committees")).toBe(2);
    expect(requestsFor("/leagues")).toBe(1);
  });
});
