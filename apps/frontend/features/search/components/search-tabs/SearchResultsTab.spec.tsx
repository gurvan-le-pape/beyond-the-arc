// apps/frontend/features/search/components/search-tabs/SearchResultsTab.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PaginatedResponse } from "@/shared/types/Pagination";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { SearchResultsTab } from "./SearchResultsTab";

interface Filters {
  readonly q?: string;
}

describe("SearchResultsTab", () => {
  const MESSAGES = {
    fetchError: "Could not load",
    noResultsTitle: "No item found",
    noResultsDescription: "Try other filters",
    prompt: "Type a name",
    itemLabel: (count: number) => `${count} items`,
  };

  function renderTab(filters: Filters, data?: PaginatedResponse<string>) {
    const useList = vi.fn(() => ({
      data,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    }));
    renderWithIntl(
      <SearchResultsTab
        state={{
          filters,
          set: vi.fn(),
          page: 1,
          pageSize: 25,
          setPage: vi.fn(),
          setPageSize: vi.fn(),
          reset: vi.fn(),
        }}
        toApiFilters={(f: Filters) => ({ search: f.q })}
        useList={useList}
        Filters={() => <div>filters</div>}
        renderItem={(item) => <p key={item}>{item}</p>}
        icon={null}
        messages={MESSAGES}
      />,
    );
    return useList;
  }

  function results(items: string[]): PaginatedResponse<string> {
    return { items, total: items.length, page: 1, limit: 25, totalPages: 1 };
  }

  it("prompts for a search, and does not query, until a filter is set", () => {
    const useList = renderTab({});
    expect(screen.getByText("Type a name")).toBeInTheDocument();
    expect(useList).toHaveBeenCalledWith(
      { search: undefined, page: 1, limit: 25 },
      { enabled: false },
    );
  });

  it("says nothing matched when a filter is set and the list is empty", () => {
    const useList = renderTab({ q: "zz" }, results([]));
    expect(screen.getByText("No item found")).toBeInTheDocument();
    expect(screen.queryByText("Type a name")).not.toBeInTheDocument();
    expect(useList).toHaveBeenCalledWith(
      { search: "zz", page: 1, limit: 25 },
      { enabled: true },
    );
  });

  it("lists the items that match", () => {
    renderTab({ q: "ma" }, results(["Martin", "Marie"]));
    expect(screen.getByText("Martin")).toBeInTheDocument();
    expect(screen.getByText("Marie")).toBeInTheDocument();
    expect(screen.getByText("filters")).toBeInTheDocument();
  });
});
