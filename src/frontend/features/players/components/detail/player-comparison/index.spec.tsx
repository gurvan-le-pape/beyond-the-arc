// src/frontend/features/players/components/detail/player-comparison/index.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Player } from "@/features/players/types/Player";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { playerDetail } from "./comparisonFixtures";
import { PlayerComparison } from "./index";

const OPPONENT = playerDetail(9, "Zoe", 18.3);

vi.mock("./OpponentPicker", () => ({
  OpponentPicker: ({
    excludeId,
    onSelect,
    onClear,
  }: {
    excludeId: number;
    onSelect: (player: Player) => void;
    onClear: () => void;
  }) => (
    <div>
      <button onClick={() => onSelect(OPPONENT)}>pick, not {excludeId}</button>
      <button onClick={onClear}>clear</button>
    </div>
  ),
}));

vi.mock("./OpponentComparison", () => ({
  OpponentComparison: ({ opponent }: { opponent: Player }) => (
    <p>comparing with {opponent.name}</p>
  ),
}));

describe("PlayerComparison", () => {
  it("compares only once an opponent is picked, and stops when cleared", () => {
    renderWithIntl(<PlayerComparison player={playerDetail(4, "Ana", 12.5)} />);

    expect(screen.queryByText(/comparing with/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("pick, not 4"));
    expect(screen.getByText("comparing with Zoe")).toBeInTheDocument();

    fireEvent.click(screen.getByText("clear"));
    expect(screen.queryByText(/comparing with/)).not.toBeInTheDocument();
  });
});
