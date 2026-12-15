// apps/frontend/features/players/components/detail/player-comparison/index.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { playerDetail } from "./comparisonFixtures";
import { PlayerComparison } from "./index";

/**
 * The player page's comparison as a reader uses it: search, pick, read, clear.
 * The real picker, search and comparison run; only the backend, which
 * `request` stands in for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type RequestOptions = Parameters<typeof request>[1];

/** The page's player: a male U18, as `playerDetail` makes everyone. */
const ANA = playerDetail(4, "Ana", 12.5);
const ZOE = playerDetail(9, "Zoe", 18.3);

/** The backend: a search finds Ana herself as well as Zoe. */
function backend(path: string, options?: RequestOptions): Promise<unknown> {
  if (path === "/players") {
    return Promise.resolve({ items: [ANA, ZOE], total: 2 });
  }
  if (path === "/players/9") return Promise.resolve(ZOE);
  return Promise.reject(
    new Error(`unexpected request ${path} ${JSON.stringify(options)}`),
  );
}

const searches = () =>
  vi
    .mocked(request)
    .mock.calls.filter(([path]) => path === "/players")
    .map(([, options]) => options?.params);

beforeEach(() => {
  vi.mocked(request).mockReset();
  vi.mocked(request).mockImplementation(backend as typeof request);
});

function renderComparison() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <PlayerComparison player={ANA} />
    </QueryClientProvider>,
  );
}

async function searchFor(text: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Player to compare/ }));
  await user.keyboard(text);
  return user;
}

describe("PlayerComparison", () => {
  it("searches nothing until a name is typed", async () => {
    const user = userEvent.setup();
    renderComparison();

    await user.click(screen.getByRole("button", { name: /Player to compare/ }));

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(searches()).toEqual([]);
  });

  it("searches among comparable players, and never offers the player themselves", async () => {
    renderComparison();

    await searchFor("zo");

    expect(
      await screen.findByRole("option", { name: /#9 Zoe/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /#4 Ana/ })).toBeNull();
    expect(searches()).toEqual([
      expect.objectContaining({
        search: "zo",
        gender: ANA.team.gender,
        category: ANA.team.category,
      }),
    ]);
  });

  it("compares with the picked player's averages, and stops once the pick is cleared", async () => {
    renderComparison();
    const user = await searchFor("zo");

    await user.click(await screen.findByRole("option", { name: /#9 Zoe/ }));

    expect(await screen.findByText("18.3")).toBeInTheDocument();
    expect(screen.getByText("12.5")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));

    await waitFor(() => expect(screen.queryByText("18.3")).toBeNull());
  });
});
