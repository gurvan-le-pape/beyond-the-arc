// apps/frontend/features/organizations/committees/components/list/committees-overview/CommitteesOverview.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { CommitteesOverview } from "./index";

function committee(id: number, code: string, name: string, leagueId: number) {
  return {
    id,
    name: `COMITE ${name.toUpperCase()}`,
    address: null,
    leagueId,
    department: { code, name },
    clubCount: id * 10,
    ffbbUrl: null,
  } as Committee;
}

describe("CommitteesOverview", () => {
  const COMMITTEES = [
    committee(3, "10", "Aube", 2),
    committee(1, "01", "Ain", 1),
    committee(2, "2A", "Corse-du-Sud", 3),
  ];
  const REGIONS = { 1: "Auvergne-Rhône-Alpes", 2: "Grand Est", 3: "Corse" };

  function renderOverview() {
    renderWithIntl(
      <CommitteesOverview committees={COMMITTEES} regionNames={REGIONS} />,
    );
    return screen.getByRole("searchbox", { name: "Find a department" });
  }

  it("groups the committees under their league, in region order", () => {
    renderOverview();
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual([
      "Auvergne-Rhône-Alpes",
      "Corse",
      "Grand Est",
    ]);
  });

  it("narrows to a department by number or name", () => {
    const search = renderOverview();
    fireEvent.change(search, { target: { value: "2a" } });
    expect(screen.getByText("Corse-du-Sud")).toBeInTheDocument();
    expect(screen.queryByText("Ain")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "AUBE" } });
    expect(screen.getByText("Aube")).toBeInTheDocument();
  });

  it("says when no department matches", () => {
    const search = renderOverview();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(
      screen.getByText("No department matches “zzz”."),
    ).toBeInTheDocument();
  });

  it("lights a row while it is hovered", () => {
    renderOverview();
    const row = screen.getByRole("link", { name: /Ain/ });
    fireEvent.mouseEnter(row);
    expect(row).toHaveClass("bg-tint-departmental");
    fireEvent.mouseLeave(row);
    expect(row).not.toHaveClass("bg-tint-departmental");
  });
});
