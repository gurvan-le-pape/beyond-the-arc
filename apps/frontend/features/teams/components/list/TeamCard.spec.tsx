// apps/frontend/features/teams/components/list/TeamCard.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Team } from "@/features/teams/types/Team";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { TeamCard } from "./TeamCard";

const TEAM = {
  id: 7,
  number: 2,
  category: "U18",
  gender: "female",
  club: { id: 3, name: "Paris Basket", committee: null },
  pool: {
    id: 4,
    letter: "A",
    championship: { level: "regional", division: 1 },
  },
} as unknown as Team;

describe("TeamCard", () => {
  it("names the team, club included, in the link to it", () => {
    renderWithIntl(<TeamCard team={TEAM} />);

    const link = screen.getByRole("link", {
      name: "See team Paris Basket -⁠ 2",
    });
    expect(link).toHaveAttribute("href", "/en/teams/7");
  });
});
