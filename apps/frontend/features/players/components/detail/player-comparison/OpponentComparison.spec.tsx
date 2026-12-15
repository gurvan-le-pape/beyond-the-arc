// apps/frontend/features/players/components/detail/player-comparison/OpponentComparison.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Player } from "@/features/players/types/Player";
import { request } from "@/shared/api/request";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { playerDetail } from "./comparisonFixtures";
import { OpponentComparison } from "./OpponentComparison";

/**
 * The opponent's averages come from their detail, which the comparison fetches
 * through the real `usePlayer`: only the backend, which `request` stands in
 * for, is faked.
 */

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

type Answer = () => Promise<unknown>;

const PLAYER = playerDetail(4, "Ana", 12.5);

/** The opponent as the picker's search returns them: no season stats. */
const OPPONENT_ROW = {
  id: 9,
  name: "Zoe",
  number: 9,
} as unknown as Player;

/** What `/players/9` answers. */
const OPPONENT_DETAIL = playerDetail(9, "Zoe", 18.3);

/** What `/players/9` answers next; a test swaps it out. */
let answer: Answer;

beforeEach(() => {
  answer = () => Promise.resolve(OPPONENT_DETAIL);
  vi.mocked(request).mockImplementation((path) =>
    path === "/players/9"
      ? (answer() as never)
      : Promise.reject(new Error(`unexpected request ${path}`)),
  );
});

function renderComparison() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderWithIntl(
    <QueryClientProvider client={client}>
      <OpponentComparison player={PLAYER} opponent={OPPONENT_ROW} />
    </QueryClientProvider>,
  );
}

describe("OpponentComparison", () => {
  it("bars the page's player against the opponent's fetched averages", async () => {
    renderComparison();

    expect(await screen.findByText("18.3")).toBeInTheDocument();
    expect(screen.getByText("12.5")).toBeInTheDocument();
    expect(screen.getByText("#4 Ana")).toBeInTheDocument();
    expect(screen.getByText("#9 Zoe")).toBeInTheDocument();
  });

  it("shows a spinner, not the comparison, while the opponent loads", () => {
    answer = () => new Promise(() => {});
    renderComparison();

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByText("#9 Zoe")).not.toBeInTheDocument();
  });

  it("offers a retry when the opponent fails to load, and the retry fetches them again", async () => {
    const user = userEvent.setup();
    answer = () => Promise.reject(new Error("backend down"));
    renderComparison();

    const retry = await screen.findByRole("button");
    expect(screen.queryByText("#9 Zoe")).not.toBeInTheDocument();

    answer = () => Promise.resolve(OPPONENT_DETAIL);
    await user.click(retry);

    expect(await screen.findByText("18.3")).toBeInTheDocument();
  });
});
