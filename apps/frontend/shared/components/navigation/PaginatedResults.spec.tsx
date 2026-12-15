// apps/frontend/shared/components/navigation/PaginatedResults.spec.tsx
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { PaginatedResponse } from "@/shared/types/Pagination";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { PaginatedResults } from "./PaginatedResults";

function page(
  overrides: Partial<PaginatedResponse<string>> = {},
): PaginatedResponse<string> {
  return {
    items: ["a", "b"],
    total: 60,
    page: 2,
    limit: 25,
    totalPages: 3,
    ...overrides,
  };
}

function renderShell(
  data: PaginatedResponse<string> | undefined,
  onPageChange = vi.fn(),
  state: { isLoading?: boolean; error?: unknown } = {},
) {
  renderWithIntl(
    <PaginatedResults
      query={{
        data,
        isLoading: state.isLoading ?? false,
        error: state.error ?? null,
        refetch: vi.fn(),
      }}
      errorMessage="Could not load"
      emptyState="Nothing here"
      pageSize={25}
      onPageSizeChange={vi.fn()}
      onPageChange={onPageChange}
      itemLabel="items"
    >
      <p>results</p>
    </PaginatedResults>,
  );
  return onPageChange;
}

interface LiveQueryProps {
  readonly initial: PaginatedResponse<string>;
  readonly onPageChange: (page: number) => void;
  /** Receives the setter that plays the query's next answer. */
  readonly exposeSetter: (
    set: (data: PaginatedResponse<string>) => void,
  ) => void;
}

/** The shell over a query whose data changes, as TanStack's does on a refetch. */
function LiveQuery({ initial, onPageChange, exposeSetter }: LiveQueryProps) {
  const [data, setData] = useState(initial);
  exposeSetter(setData);
  return (
    <PaginatedResults
      query={{ data, isLoading: false, error: null, refetch: vi.fn() }}
      errorMessage="Could not load"
      emptyState="Nothing here"
      pageSize={25}
      onPageSizeChange={vi.fn()}
      onPageChange={onPageChange}
      itemLabel="items"
    >
      <p>results</p>
    </PaginatedResults>
  );
}

describe("PaginatedResults", () => {
  it("shows the empty state before the query has run", () => {
    renderShell(undefined);

    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.queryByText("results")).not.toBeInTheDocument();
  });

  it("shows the empty state when the query returns no item", () => {
    renderShell(page({ items: [], total: 0, page: 1, totalPages: 0 }));

    expect(screen.getByText("Nothing here")).toBeInTheDocument();
  });

  it("shows the error over any data", () => {
    renderShell(page(), vi.fn(), { error: new Error("boom") });

    expect(screen.getByText("Could not load")).toBeInTheDocument();
    expect(screen.queryByText("results")).not.toBeInTheDocument();
  });

  it("reports pages one-based, as the API counts them", async () => {
    const user = userEvent.setup();
    const onPageChange = renderShell(page());

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);

    await user.click(screen.getByRole("button", { name: "First page" }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
  });

  it("hides the pagination when everything fits on one page", () => {
    renderShell(page({ page: 1, totalPages: 1, total: 2 }));

    expect(screen.getByText("results")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Next page" }),
    ).not.toBeInTheDocument();
  });

  it("goes back to the first page from a page past the last one", () => {
    const onPageChange = renderShell(
      page({ items: [], page: 9, totalPages: 3 }),
    );

    expect(onPageChange).toHaveBeenCalledWith(1);
    expect(screen.queryByText("Nothing here")).not.toBeInTheDocument();
  });

  it("stays on a page that exists", () => {
    const onPageChange = renderShell(page({ page: 2, totalPages: 3 }));

    expect(screen.getByText("results")).toBeInTheDocument();
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("goes back to the first page when the list shrinks below the page shown", () => {
    const onPageChange = vi.fn();
    let answer: (data: PaginatedResponse<string>) => void = () => {};
    renderWithIntl(
      <LiveQuery
        initial={page({ page: 3, totalPages: 3 })}
        onPageChange={onPageChange}
        exposeSetter={(set) => {
          answer = set;
        }}
      />,
    );
    expect(onPageChange).not.toHaveBeenCalled();

    act(() => {
      answer(page({ items: [], page: 3, totalPages: 2, total: 40 }));
    });
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("reports a new page size and goes back to the first page", async () => {
    const user = userEvent.setup();
    const onPageSizeChange = vi.fn();
    const onPageChange = vi.fn();
    renderWithIntl(
      <PaginatedResults
        query={{
          data: page(),
          isLoading: false,
          error: null,
          refetch: vi.fn(),
        }}
        errorMessage="Could not load"
        emptyState="Nothing here"
        pageSize={25}
        onPageSizeChange={onPageSizeChange}
        onPageChange={onPageChange}
        itemLabel="items"
      >
        <p>results</p>
      </PaginatedResults>,
    );

    await user.click(screen.getByRole("button", { name: /Results per page$/ }));
    await user.click(screen.getByRole("option", { name: "100" }));

    expect(onPageSizeChange).toHaveBeenCalledWith(100);
    expect(onPageChange).toHaveBeenCalledWith(1);
  });
});
