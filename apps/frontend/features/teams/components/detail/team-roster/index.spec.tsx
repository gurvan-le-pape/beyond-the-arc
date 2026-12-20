// apps/frontend/features/teams/components/detail/team-roster/index.spec.tsx
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { TeamPlayerRef } from "@/features/teams/types/TeamDetail";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { TeamRoster } from "./index";

// Numbers and averages that sort differently as text: "10" < "23" < "4".
const PLAYERS = [
  player(1, "Ana", 23, 3),
  player(2, "Bea", 4, 12),
  player(3, "Cleo", 10, 9.5),
];

function player(
  id: number,
  name: string,
  number: number,
  pointsPerGame: number,
): TeamPlayerRef {
  return {
    id,
    name,
    number,
    position: "PG",
    teamId: 1,
    seasonStats: { gamesPlayed: 10, pointsPerGame },
  } as unknown as TeamPlayerRef;
}

/** The players' names, top row first. */
const order = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[1]?.textContent);

describe("TeamRoster", () => {
  it("opens with the lowest shirt number first, numbers compared as numbers", () => {
    renderWithIntl(<TeamRoster players={PLAYERS} />);

    expect(order()).toEqual(["Bea", "Cleo", "Ana"]);
  });

  it("sorts by a column's header, most first, and the next click reverses it", async () => {
    const user = userEvent.setup();
    renderWithIntl(<TeamRoster players={PLAYERS} />);
    const points = screen.getByRole("button", { name: "Points / game" });

    await user.click(points);
    expect(order()).toEqual(["Bea", "Cleo", "Ana"]);

    await user.click(points);
    expect(order()).toEqual(["Ana", "Cleo", "Bea"]);
  });

  it("sorts another column from its first click, whatever the last one did", async () => {
    const user = userEvent.setup();
    renderWithIntl(<TeamRoster players={PLAYERS} />);

    await user.click(screen.getByRole("button", { name: "Points / game" }));
    await user.click(screen.getByRole("button", { name: "Player" }));

    expect(order()).toEqual(["Cleo", "Bea", "Ana"]);
  });
});
