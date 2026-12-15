// apps/frontend/shared/components/navigation/Pagination.spec.tsx
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/testing/renderWithIntl";

import { Pagination } from "./Pagination";

describe("Pagination", () => {
  function renderAt(page: number, totalPages = 12) {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    renderWithIntl(
      <Pagination
        pagination={{ page, totalPages, total: totalPages * 25, limit: 25 }}
        pageSize={25}
        onPageSizeChange={onPageSizeChange}
        onPageChange={onPageChange}
        label="players"
      />,
    );
    return { onPageChange, onPageSizeChange };
  }

  it("reports pages counting from one", async () => {
    const { onPageChange } = renderAt(6);
    const user = userEvent.setup();
    for (const name of [
      "First page",
      "Previous page",
      "Next page",
      "Last page",
    ])
      await user.click(screen.getByRole("button", { name }));
    await user.click(screen.getByRole("button", { name: "7" }));
    expect(onPageChange.mock.calls).toEqual([[1], [5], [7], [12], [7]]);
  });

  it("marks the current page and lists gaps around it", () => {
    renderAt(6);
    expect(screen.getByRole("button", { name: "6" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getAllByText("...")).toHaveLength(2);
  });

  it("disables going back on the first page and forward on the last", () => {
    renderAt(1);
    expect(screen.getByRole("button", { name: "First page" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("reports a new page size, and nothing else", async () => {
    const { onPageChange, onPageSizeChange } = renderAt(3);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Results per page/ }));
    await user.click(screen.getByRole("option", { name: "100" }));
    expect(onPageSizeChange).toHaveBeenCalledWith(100);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});
