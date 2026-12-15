// apps/frontend/features/search/components/search-tabs/SearchResultsTab.tsx
"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentType, ReactNode } from "react";

import { LIST_ENTITY_CARD_GRID } from "@/shared/components/domain/ListEntityCard";
import { EmptyState } from "@/shared/components/feedback/EmptyState";
import { PaginatedResults } from "@/shared/components/navigation/PaginatedResults";
import type { FilterProps } from "@/shared/hooks/useFilterState";
import type { PaginatedResponse } from "@/shared/types/Pagination";
import { hasCriteria } from "@/shared/utils/hasCriteria";

/** A list's filters and pagination, as its `use*FilterState` hook returns them. */
interface SearchFilterState<V> extends FilterProps<V> {
  readonly page: number;
  readonly pageSize: number;
  readonly setPage: (page: number) => void;
  readonly setPageSize: (size: number) => void;
  readonly reset: () => void;
}

/** The parts of a list query the tab reads: TanStack's result. */
interface SearchListQuery<T> {
  readonly data: PaginatedResponse<T> | undefined;
  readonly isLoading: boolean;
  readonly error: unknown;
  readonly refetch: () => unknown;
}

/** The copy a tab shows, resolved by the tab from its own namespaces. */
interface SearchTabMessages {
  readonly fetchError: string;
  readonly noResultsTitle: string;
  readonly noResultsDescription: string;
  /** What to type or pick before anything is listed. */
  readonly prompt: string;
  /** The item noun agreed with `count`, for the pagination's total. */
  readonly itemLabel: (count: number) => string;
}

interface SearchResultsTabProps<V, P extends object, T> {
  /** The tab's filter state, from its `use*FilterState` hook. */
  readonly state: SearchFilterState<V>;
  /** The filter values as the API names them, without pagination. */
  readonly toApiFilters: (filters: V) => P;
  /**
   * The list hook. It is called on every render, so pass the same hook every
   * time, as a module-level function.
   */
  readonly useList: (
    filters: P & { page: number; limit: number },
    options: { enabled: boolean },
  ) => SearchListQuery<T>;
  readonly Filters: ComponentType<FilterProps<V> & { onReset: () => void }>;
  readonly renderItem: (item: T) => ReactNode;
  /** The no-results icon. */
  readonly icon: ReactNode;
  readonly messages: SearchTabMessages;
}

/**
 * One tab of the search page: its filter panel, the matching items as a card
 * grid, and pagination.
 *
 * **Nothing is listed until a filter or search narrows the list.** An unfiltered
 * page is an arbitrary slice of hundreds of thousands of rows, so until then
 * the query does not run and the tab shows a prompt; once something is set and
 * nothing matches, it shows the no-results message instead.
 *
 * Each tab holds its own filter state in the URL, so switching tabs does not
 * carry one tab's filters into another.
 */
export function SearchResultsTab<V, P extends object, T>({
  state,
  toApiFilters,
  useList,
  Filters,
  renderItem,
  icon,
  messages,
}: SearchResultsTabProps<V, P, T>) {
  const t = useTranslations("search");
  const { filters, set, page, pageSize, setPage, setPageSize, reset } = state;

  const criteria = toApiFilters(filters);
  const searching = hasCriteria(criteria);
  const query = useList(
    { ...criteria, page, limit: pageSize },
    { enabled: searching },
  );

  return (
    <div className="space-y-6">
      <Filters filters={filters} set={set} onReset={reset} />

      <PaginatedResults
        query={query}
        errorMessage={messages.fetchError}
        emptyState={
          searching ? (
            <EmptyState
              icon={icon}
              title={messages.noResultsTitle}
              description={messages.noResultsDescription}
            />
          ) : (
            <EmptyState
              icon={<Search className="w-16 h-16" />}
              title={t("prompt.title")}
              description={messages.prompt}
            />
          )
        }
        pageSize={pageSize}
        onPageSizeChange={setPageSize}
        onPageChange={setPage}
        itemLabel={messages.itemLabel(query.data?.total ?? 0)}
      >
        <div className={LIST_ENTITY_CARD_GRID}>
          {query.data?.items.map(renderItem)}
        </div>
      </PaginatedResults>
    </div>
  );
}
