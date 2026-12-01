// src/frontend/features/players/components/detail/player-comparison/OpponentComparison.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePlayer } from "@/features/players/api/usePlayers";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { playerDetail } from "./comparisonFixtures";
import { OpponentComparison } from "./OpponentComparison";

vi.mock("@/features/players/api/usePlayers", () => ({ usePlayer: vi.fn() }));

const PLAYER = playerDetail(4, "Ana", 12.5);
const OPPONENT = playerDetail(9, "Zoe", 18.3);

function playerQuery(state: Partial<ReturnType<typeof usePlayer>>) {
  vi.mocked(usePlayer).mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...state,
  } as unknown as ReturnType<typeof usePlayer>);
}

describe("OpponentComparison", () => {
  beforeEach(() => {
    vi.mocked(usePlayer).mockReset();
  });

  it("fetches the opponent's detail and bars both players' averages", () => {
    playerQuery({ data: OPPONENT });
    renderWithIntl(<OpponentComparison player={PLAYER} opponent={OPPONENT} />);

    expect(usePlayer).toHaveBeenCalledWith(9);
    expect(screen.getByText("#4 Ana")).toBeInTheDocument();
    expect(screen.getByText("#9 Zoe")).toBeInTheDocument();
    expect(screen.getByText("12.5")).toBeInTheDocument();
    expect(screen.getByText("18.3")).toBeInTheDocument();
  });

  it("shows a spinner while the opponent loads", () => {
    playerQuery({ isLoading: true });
    renderWithIntl(<OpponentComparison player={PLAYER} opponent={OPPONENT} />);

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByText("#9 Zoe")).not.toBeInTheDocument();
  });

  it("offers a retry when the opponent fails to load", () => {
    const refetch = vi.fn();
    playerQuery({ isError: true, refetch });
    renderWithIntl(<OpponentComparison player={PLAYER} opponent={OPPONENT} />);

    fireEvent.click(screen.getByRole("button"));
    expect(refetch).toHaveBeenCalled();
    expect(screen.queryByText("#9 Zoe")).not.toBeInTheDocument();
  });
});
