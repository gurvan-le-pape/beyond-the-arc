// apps/frontend/features/search/components/quick-search/QuickSearchPanel.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { QuickSearchPanel } from "./QuickSearchPanel";

/**
 * The quick search as a reader sees it: the message in place of the rows, and
 * where each row leads. The real queries run; only the backend, which
 * `request` stands in for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type Group = "/clubs" | "/teams" | "/players";
type Answer = () => Promise<unknown>;

/** What each group answers next; a test swaps them out. */
let answers: Record<Group, Answer>;

/**
 * How long a wait after typing may take: the debounce, then the answers. Well
 * past findBy's 1 s default, which a loaded CI runner can overrun.
 */
const ANSWERED = { timeout: 3000 };

const CLUB = { id: 1, name: "ASVEL", city: "Villeurbanne" };
const TEAM = {
  id: 2,
  number: 1,
  category: "U18",
  gender: "male",
  club: { id: 1, name: "ASVEL" },
};
const PLAYER = { id: 3, name: "Ana Asvel", team: TEAM };

function page(items: unknown[]) {
  return Promise.resolve({ items, total: items.length });
}

function empty() {
  return page([]);
}

function failing() {
  return Promise.reject(new Error("backend down"));
}

beforeEach(() => {
  vi.mocked(request).mockReset();
  answers = {
    "/clubs": () => page([CLUB]),
    "/teams": () => page([TEAM]),
    "/players": () => page([PLAYER]),
  };
  vi.mocked(request).mockImplementation((path) =>
    path in answers
      ? (answers[path as Group]() as never)
      : Promise.reject(new Error(`unexpected request ${path}`)),
  );
});

async function search(term: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <QuickSearchPanel onPick={vi.fn()} />
    </QueryClientProvider>,
  );
  await userEvent.setup().type(screen.getByRole("searchbox"), term);
}

function hrefIn(group: string) {
  return within(screen.getByRole("group", { name: group }))
    .getByRole("option")
    .getAttribute("href");
}

describe("QuickSearchPanel", () => {
  it("asks for two letters until a name is long enough to search", async () => {
    await search("a");

    expect(screen.getByText(/Type at least two letters/)).toBeInTheDocument();
  });

  it("links each row to its page, and the last to Explore with the term", async () => {
    await search("asv");

    expect(
      await screen.findByText("Ana Asvel", {}, ANSWERED),
    ).toBeInTheDocument();
    expect(hrefIn("Clubs")).toBe("/organizations/clubs/1");
    expect(hrefIn("Teams")).toBe("/teams/2");
    expect(hrefIn("Players")).toBe("/players/3");
    expect(
      screen.getByRole("option", { name: /See all results for “asv”/ }),
    ).toHaveAttribute("href", "/search?tab=players&q=asv");
  });

  it("says it is searching while a search is out, then that nothing matched", async () => {
    // Made before the search: "Searching…" can show before the request is sent.
    let answerPlayers: (rows: unknown) => void = () => {};
    const playersAnswer = new Promise((resolve) => {
      answerPlayers = resolve;
    });
    answers = {
      "/clubs": empty,
      "/teams": empty,
      "/players": () => playersAnswer,
    };
    await search("zz");

    expect(
      await screen.findByText("Searching…", {}, ANSWERED),
    ).toBeInTheDocument();
    answerPlayers({ items: [], total: 0 });
    expect(
      await screen.findByText(
        "No club, team or player matches “zz”.",
        {},
        ANSWERED,
      ),
    ).toBeInTheDocument();
  });

  it("reports the search unavailable when all three searches fail", async () => {
    answers = { "/clubs": failing, "/teams": failing, "/players": failing };
    await search("zz");

    expect(
      await screen.findByText(/Search is unavailable right now/, {}, ANSWERED),
    ).toBeInTheDocument();
  });
});
