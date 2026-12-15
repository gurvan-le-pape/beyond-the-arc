// apps/frontend/features/competitions/championships/components/list/championships-overview/OrganiserPicker.spec.tsx
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { OrganiserPicker } from "./OrganiserPicker";

describe("OrganiserPicker", () => {
  const ORGANISERS = [
    { id: 1, name: "Ain", code: "1", group: "Auvergne-Rhône-Alpes" },
    { id: 2, name: "Corse-du-Sud", code: "2A", group: "Corse" },
  ];

  function renderPicker() {
    const onHighlight = vi.fn();
    renderWithIntl(
      <OrganiserPicker
        level="departmental"
        organisers={ORGANISERS}
        highlighted={null}
        onHighlight={onHighlight}
        rowProps={() => ({
          onMouseEnter: vi.fn(),
          onMouseLeave: vi.fn(),
          onFocus: vi.fn(),
          onBlur: vi.fn(),
        })}
        hrefFor={(id) => `/championships?committee=${id}`}
        onSelect={vi.fn()}
      />,
    );
    return {
      search: screen.getByRole("searchbox", { name: "Find a department" }),
      onHighlight,
    };
  }

  it("narrows the committees by department number", () => {
    const { search, onHighlight } = renderPicker();
    fireEvent.change(search, { target: { value: "2a" } });
    expect(screen.getByText("Corse-du-Sud")).toBeInTheDocument();
    expect(screen.queryByText("Ain")).not.toBeInTheDocument();
    // A row the search removes never fires its mouse-leave.
    expect(onHighlight).toHaveBeenCalledWith(null);
  });

  it("says when no department matches", () => {
    const { search } = renderPicker();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(
      screen.getByText("No department matches “zzz”."),
    ).toBeInTheDocument();
  });
});
