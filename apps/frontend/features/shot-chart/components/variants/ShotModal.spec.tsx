// apps/frontend/features/shot-chart/components/variants/ShotModal.spec.tsx
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { NamedEntity } from "@/shared/types/NamedEntity";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { ShotModal } from "./ShotModal";

const PLAYER: NamedEntity = { id: 7, name: "David Da Costa" };

const openChart = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Shot chart" }));
  return screen.getByRole("dialog");
};

/** A stats table's chart button, as the match page writes one. */
function Harness() {
  const [player, setPlayer] = useState<NamedEntity | null>(null);
  return (
    <>
      <button type="button" onClick={() => setPlayer(PLAYER)}>
        Shot chart
      </button>
      <ShotModal
        open={player !== null}
        player={player}
        onClose={() => setPlayer(null)}
        shots={[]}
        header={<span>Brest v Quimper</span>}
      />
    </>
  );
}

describe("ShotModal", () => {
  beforeAll(() => {
    // jsdom has no ResizeObserver; the court measures itself with one.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("is named by the chart's title", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);

    const dialog = await openChart(user);

    expect(dialog).toHaveAccessibleName(/David Da Costa/);
  });

  it.each([
    [
      "Escape",
      (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}"),
    ],
    [
      "the close button",
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole("button", { name: /close|fermer/i })),
    ],
  ])("closes on %s and gives focus back to the button", async (_, close) => {
    const user = userEvent.setup();
    renderWithIntl(<Harness />);
    await openChart(user);

    await close(user);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Shot chart" })).toHaveFocus(),
    );
  });
});
