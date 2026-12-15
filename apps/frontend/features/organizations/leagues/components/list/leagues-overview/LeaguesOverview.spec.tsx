// apps/frontend/features/organizations/leagues/components/list/leagues-overview/LeaguesOverview.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { League } from "@/features/organizations/leagues/types/League";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { LeaguesOverview } from "./index";

function league(id: number, region: string, clubCount: number): League {
  return {
    id,
    name: `LIGUE ${region.toUpperCase()}`,
    address: null,
    region: { code: String(id), name: region },
    clubCount,
    committeeCount: 4,
    ffbbUrl: null,
  };
}

describe("LeaguesOverview", () => {
  const LEAGUES = [league(1, "Bretagne", 120), league(2, "Île-de-France", 400)];

  it("ranks the leagues by club count", () => {
    renderWithIntl(<LeaguesOverview leagues={LEAGUES} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Île-de-France");
    expect(rows[1]).toHaveTextContent("Bretagne");
  });

  it("lights a row while it has focus", () => {
    renderWithIntl(<LeaguesOverview leagues={LEAGUES} />);
    const row = screen.getByRole("link", { name: /Bretagne/ });
    fireEvent.focus(row);
    expect(row).toHaveClass("bg-tint-regional");
    fireEvent.blur(row);
    expect(row).not.toHaveClass("bg-tint-regional");
  });
});
