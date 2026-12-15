// apps/frontend/features/competitions/championships/components/list/championships-overview/useOrganisers.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import type { League } from "@/features/organizations/leagues/types/League";
import { request } from "@/shared/api/request";

import { useOrganisers } from "./useOrganisers";

/**
 * The championships picker's organisers, from the real league and committee
 * lookups: only the backend, which `request` stands in for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type Answer = () => Promise<unknown>;

const ARA = 2;
const CORSE = 1;

/** Out of region-name order, as the API may send them. */
const LEAGUES = [
  { id: CORSE, region: { code: "94", name: "Corse" } },
  { id: ARA, region: { code: "84", name: "Auvergne-Rhône-Alpes" } },
] as League[];

/** Two leagues' committees, so a committee can be grouped under the wrong one. */
const COMMITTEES = [
  { id: 20, leagueId: CORSE, department: { code: "2A", name: "Corse-du-Sud" } },
  { id: 10, leagueId: ARA, department: { code: "01", name: "Ain" } },
] as Committee[];

/** What each lookup answers; a test swaps one out. */
let answers: Record<"/leagues" | "/committees", Answer>;

beforeEach(() => {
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

function renderOrganisers(level: "regional" | "departmental") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useOrganisers(level), {
    wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

describe("useOrganisers", () => {
  it("lists the leagues by region name for the regional tab", async () => {
    const { result } = renderOrganisers("regional");

    await waitFor(() =>
      expect(result.current.organisers.map((o) => o.name)).toEqual([
        "Auvergne-Rhône-Alpes",
        "Corse",
      ]),
    );
  });

  it("lists the committees in department order, each under its own league's region", async () => {
    const { result } = renderOrganisers("departmental");

    await waitFor(() =>
      expect(result.current.organisers).toEqual([
        { id: 10, name: "Ain", code: "1", group: "Auvergne-Rhône-Alpes" },
        { id: 20, name: "Corse-du-Sud", code: "2A", group: "Corse" },
      ]),
    );
  });

  it("is still loading the committees while the regions they are grouped by have not come", async () => {
    let answerLeagues: (leagues: League[]) => void = () => {};
    answers["/leagues"] = () =>
      new Promise((resolve) => {
        answerLeagues = resolve;
      });
    const { result } = renderOrganisers("departmental");

    await waitFor(() => expect(result.current.organisers).toHaveLength(2));
    expect(result.current.isLoading).toBe(true);

    act(() => answerLeagues(LEAGUES));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  it("reports a failed region lookup on the departmental tab, and retry fetches it again", async () => {
    answers["/leagues"] = () => Promise.reject(new Error("backend down"));
    const { result } = renderOrganisers("departmental");

    await waitFor(() => expect(result.current.error).not.toBeNull());

    answers["/leagues"] = () => Promise.resolve(LEAGUES);
    await act(async () => {
      await result.current.retry();
    });

    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.organisers.map((o) => o.group)).toEqual([
      "Auvergne-Rhône-Alpes",
      "Corse",
    ]);
  });

  it("reports a failed committee lookup over the regions'", async () => {
    answers["/committees"] = () => Promise.reject(new Error("committees down"));
    answers["/leagues"] = () => Promise.reject(new Error("leagues down"));
    const { result } = renderOrganisers("departmental");

    await waitFor(() =>
      expect(result.current.error?.message).toBe("committees down"),
    );
  });
});
