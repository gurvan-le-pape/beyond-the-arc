// apps/frontend/features/players/components/detail/PlayerHeader.spec.tsx
import { screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import common from "@/messages/en/common.json";
import players from "@/messages/en/players.json";
import { renderWithIntl } from "@/testing/renderWithIntl";

import type { Player } from "../../types/Player";
import { PlayerHeader } from "./PlayerHeader";

vi.mock("next-intl/server", () => ({
  getTranslations: (namespace: "common" | "players") =>
    Promise.resolve(
      createTranslator({
        locale: "en",
        messages: { common, players },
        namespace,
      }),
    ),
}));

const PLAYER = {
  id: 1,
  name: "Ana Martin",
  number: 10,
  position: "PG",
  heightCm: 175,
  weightKg: 65,
  birthdate: "2008-06-15",
  teamId: 7,
  team: {
    id: 7,
    number: 2,
    clubId: 3,
    category: "U18",
    gender: "female",
    club: { id: 3, name: "Paris Basket" },
    pool: {
      id: 4,
      letter: "A",
      championship: { id: 5, level: "regional", division: 1 },
    },
  },
} as unknown as Player;

describe("PlayerHeader", () => {
  it("names the player's team, club included, in the link to it", async () => {
    renderWithIntl(await PlayerHeader({ player: PLAYER }));

    const link = screen.getByRole("link", {
      name: "See team Paris Basket -⁠ 2",
    });
    expect(link).toHaveAttribute("href", "/en/teams/7");
  });
});
