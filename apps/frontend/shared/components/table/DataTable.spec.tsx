// apps/frontend/shared/components/table/DataTable.spec.tsx
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";
import { take } from "@/testing/take";

import { DataTable, type TableColumn } from "./DataTable";

interface Row {
  id: number;
  name: string;
  points: number;
}

const ROWS: Row[] = [
  { id: 1, name: "Brest", points: 12 },
  { id: 2, name: "Rennes", points: 9 },
];

const COLUMNS: TableColumn<Row>[] = [
  { key: "name", header: "Club", render: (r) => r.name, emphasis: true },
  {
    key: "points",
    header: "Pts",
    tooltip: "Points",
    numeric: true,
    sort: "descending",
    divider: "left",
    render: (r) => r.points,
  },
];

describe("DataTable", () => {
  it("draws a header cell per column, with its tooltip and sort state", () => {
    renderWithIntl(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        emptyMessage="No clubs"
      />,
    );
    const [club, points] = take(screen.getAllByRole("columnheader"), 2);

    expect(club).toHaveTextContent("Club");
    expect(points).toHaveAttribute("title", "Points");
    expect(points).toHaveAttribute("aria-sort", "descending");
    expect(points.className).toContain("text-right");
  });

  it("gives a column's header and body cells the same axes", () => {
    renderWithIntl(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        emptyMessage="No clubs"
      />,
    );
    const [, header] = take(screen.getAllByRole("columnheader"), 2);
    const [, cell] = take(screen.getAllByRole("cell"), 2);

    for (const axis of ["text-right", "tabular-nums", "border-l"]) {
      expect(header.className).toContain(axis);
      expect(cell.className).toContain(axis);
    }
    expect(screen.getAllByRole("cell")[0]?.className).toContain("font-bold");
  });

  it("shows the empty message across every column when there are no rows", () => {
    renderWithIntl(
      <DataTable
        columns={COLUMNS}
        rows={[]}
        getRowKey={(r) => r.id}
        emptyMessage="No clubs"
      />,
    );
    const cell = screen.getByRole("cell");

    expect(cell).toHaveTextContent("No clubs");
    expect(cell).toHaveAttribute("colspan", "2");
  });

  it("links a row through its lead cell when the row has a destination", () => {
    renderWithIntl(
      <DataTable
        columns={COLUMNS}
        rows={ROWS}
        getRowKey={(r) => r.id}
        emptyMessage="No clubs"
        getRowHref={(r) => (r.id === 1 ? `/clubs/${r.id}` : undefined)}
        getRowLabel={(r) => `Open ${r.name}`}
      />,
    );
    const [, brest, rennes] = take(screen.getAllByRole("row"), 3);

    expect(
      within(brest).getByRole("link", { name: "Open Brest" }),
    ).toHaveAttribute("href", expect.stringContaining("/clubs/1"));
    expect(within(rennes).queryByRole("link")).toBeNull();
  });
});
