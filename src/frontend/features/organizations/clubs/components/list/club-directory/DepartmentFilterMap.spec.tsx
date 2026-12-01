// src/frontend/features/organizations/clubs/components/list/club-directory/DepartmentFilterMap.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { DepartmentFilterMap } from "./DepartmentFilterMap";

describe("DepartmentFilterMap", () => {
  const COMMITTEES = [
    {
      id: 10,
      leagueId: 2,
      clubCount: 43,
      department: { code: "01", name: "Ain" },
    },
    {
      id: 20,
      leagueId: 3,
      clubCount: 12,
      department: { code: "2A", name: "Corse-du-Sud" },
    },
  ] as Committee[];

  it("labels each department by its number without leading zeros", () => {
    renderWithIntl(
      <DepartmentFilterMap
        committees={COMMITTEES}
        filters={{ q: undefined, league: 2, committee: 10 }}
        set={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Click a department to list its clubs, and again to clear it.",
      ),
    ).toBeInTheDocument();
    expect(document.body.innerHTML).toContain("Ain (1), 43 clubs");
  });
});
