// apps/frontend/features/competitions/championships/components/list/championships-overview/OrganiserChampionships.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { OrganiserChampionships } from "./OrganiserChampionships";

/**
 * One organiser's championships, through the real `useChampionships`: only the
 * backend, which `request` stands in for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type RequestOptions = Parameters<typeof request>[1];
type Answer = (options?: RequestOptions) => Promise<unknown>;

/** Two championships, three pools between them. */
const CHAMPIONSHIPS = [
  {
    id: 300,
    division: 1,
    category: "U13",
    gender: "female",
    pools: [
      { id: 3000, letter: "A", nbMatchdays: 7 },
      { id: 3001, letter: "B", nbMatchdays: 7 },
    ],
  },
  {
    id: 301,
    division: 1,
    category: "U15",
    gender: "male",
    pools: [{ id: 3010, letter: "A", nbMatchdays: 9 }],
  },
] as Championship[];

const AIN = { id: 11, name: "Ain", code: "1", group: "Auvergne-Rhône-Alpes" };
const CORSE = { id: 5, name: "Corse", code: "94" };

/** What `/championships` answers next; a test swaps it out. */
let answer: Answer;

beforeEach(() => {
  vi.mocked(request).mockReset();
  answer = () =>
    Promise.resolve({ items: CHAMPIONSHIPS, total: CHAMPIONSHIPS.length });
  vi.mocked(request).mockImplementation((path, options) =>
    path === "/championships"
      ? (answer(options) as never)
      : Promise.reject(new Error(`unexpected request ${path}`)),
  );
});

const championshipRequests = () =>
  vi.mocked(request).mock.calls.map(([, options]) => options?.params);

function renderOrganiser(
  props: Partial<Parameters<typeof OrganiserChampionships>[0]> = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <OrganiserChampionships
        level="departmental"
        id={AIN.id}
        organiser={AIN}
        onBack={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe("OrganiserChampionships", () => {
  it("shows a committee's championships, asked for by committee, under its code and region", async () => {
    renderOrganiser();

    expect(
      screen.getByRole("heading", { name: "1 · Ain", level: 2 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Auvergne-Rhône-Alpes · 2 championships · 3 pools",
      ),
    ).toBeInTheDocument();
    expect(championshipRequests()).toEqual([
      expect.objectContaining({ level: "departmental", committeeId: AIN.id }),
    ]);
    expect(championshipRequests()[0]).not.toHaveProperty("leagueId");
  });

  it("shows a league's championships, asked for by league, under its region alone", async () => {
    answer = () => Promise.resolve({ items: CHAMPIONSHIPS.slice(1), total: 1 });
    renderOrganiser({ level: "regional", id: CORSE.id, organiser: CORSE });

    expect(
      screen.getByRole("heading", { name: "Corse", level: 2 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("1 championship · 1 pool"),
    ).toBeInTheDocument();
    expect(championshipRequests()).toEqual([
      expect.objectContaining({ level: "regional", leagueId: CORSE.id }),
    ]);
    expect(championshipRequests()[0]).not.toHaveProperty("committeeId");
  });

  it("shows the loading block, and no counts, until the championships come", () => {
    answer = () => new Promise(() => {});
    renderOrganiser();

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.getByText("Auvergne-Rhône-Alpes")).toBeInTheDocument();
  });

  it("offers a retry when the championships fail, and shows them once it succeeds", async () => {
    const user = userEvent.setup();
    answer = () => Promise.reject(new Error("backend down"));
    renderOrganiser();

    const retry = await screen.findByRole("button", { name: /retry|again/i });
    answer = () =>
      Promise.resolve({ items: CHAMPIONSHIPS, total: CHAMPIONSHIPS.length });
    await user.click(retry);

    await waitFor(() =>
      expect(
        screen.getByText("Auvergne-Rhône-Alpes · 2 championships · 3 pools"),
      ).toBeInTheDocument(),
    );
  });

  it("goes back to the list from its back button", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    renderOrganiser({ onBack });

    await user.click(screen.getByRole("button", { name: "All committees" }));

    expect(onBack).toHaveBeenCalledOnce();
  });
});
