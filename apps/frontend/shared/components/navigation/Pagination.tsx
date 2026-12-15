// apps/frontend/shared/components/navigation/Pagination.tsx
"use client";

import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Select } from "@/shared/components/forms/Select";
import { Button } from "@/shared/components/primitives/Button";
import { IconButton } from "@/shared/components/primitives/IconButton";
import { Text } from "@/shared/components/typography/Text";
import { PAGE_SIZES } from "@/shared/constants/pagination";
import type { Pagination as PaginationType } from "@/shared/types/Pagination";
import { pageNumbers } from "@/shared/utils/pageNumbers";

interface PaginationProps {
  readonly pagination: PaginationType;
  readonly pageSize: number;
  readonly onPageSizeChange: (size: number) => void;
  /** Called with a page counting from one, as `pagination.page` does. */
  readonly onPageChange: (page: number) => void;
  /**
   * The item noun, already agreed with `pagination.total` by the caller — the
   * plural rule belongs to the noun, and the noun belongs to the caller's
   * namespace. Passing a bare plural rendered `(1 joueurs)` on any filter
   * matching one row.
   */
  readonly label: string;
}

/**
 * The page control beneath a paginated list: item count, page-size select, and
 * page navigation. Pages count from one, in and out.
 *
 * Changing the page size only reports the size: going back to the first page
 * is the caller's to do. Page sizes come from `PAGE_SIZES`, not a prop, so the
 * select and the `size` query parameter accept the same set. On narrow screens
 * the numbered pages collapse to a current-page indicator, keeping
 * first/previous/next/last reachable.
 */
export function Pagination({
  pagination,
  pageSize,
  onPageSizeChange,
  onPageChange,
  label,
}: PaginationProps) {
  const t = useTranslations("filters");
  const tCommon = useTranslations("common");
  const { page, totalPages } = pagination;
  const onFirst = page <= 1;
  const onLast = page >= totalPages;

  return (
    <div className="flex flex-col md:flex-row md:justify-between md:items-center px-4 sm:px-6 py-4 border-t border-divide surface-base gap-4">
      <div className="text-sm text-text-body">
        {t("pagination.pageInfo", {
          page,
          totalPages,
          total: pagination.total,
          label,
        })}
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="flex items-center gap-2">
          {/* The select carries the same name, hidden; this is its visible twin. */}
          <Text
            variant="label"
            as="span"
            className="whitespace-nowrap"
            aria-hidden="true"
          >
            {tCommon("withColon", { label: t("pagination.resultsPerPage") })}
          </Text>
          <div className="w-24">
            <Select
              label={t("pagination.resultsPerPage")}
              hideLabel
              value={pageSize}
              onChange={(size) => {
                if (size !== undefined) onPageSizeChange(size);
              }}
              options={PAGE_SIZES.map((size) => ({
                value: size,
                label: String(size),
              }))}
            />
          </div>
        </div>

        <div className="flex items-center gap-1">
          <IconButton
            variant="control"
            label={t("pagination.firstPage")}
            isDisabled={onFirst}
            onPress={() => onPageChange(1)}
          >
            <ChevronsLeft aria-hidden="true" />
          </IconButton>
          <IconButton
            variant="control"
            label={t("pagination.previousPage")}
            isDisabled={onFirst}
            onPress={() => onPageChange(page - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </IconButton>

          <div className="hidden sm:flex items-center gap-1">
            {pageNumbers(page, totalPages).map((slot, index) =>
              slot === "gap" ? (
                <span
                  key={index < 2 ? "gap-start" : "gap-end"}
                  className="px-3 py-1.5 text-text-secondary"
                >
                  ...
                </span>
              ) : (
                <Button
                  key={slot}
                  size="sm"
                  variant={slot === page ? "primary" : "control"}
                  aria-current={slot === page ? "page" : undefined}
                  onPress={() => onPageChange(slot)}
                >
                  {slot}
                </Button>
              ),
            )}
          </div>

          <div className="sm:hidden px-3 py-1.5 bg-solid-primary text-on-solid-primary rounded-lg font-medium">
            {page}
          </div>

          <IconButton
            variant="control"
            label={t("pagination.nextPage")}
            isDisabled={onLast}
            onPress={() => onPageChange(page + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </IconButton>
          <IconButton
            variant="control"
            label={t("pagination.lastPage")}
            isDisabled={onLast}
            onPress={() => onPageChange(totalPages)}
          >
            <ChevronsRight aria-hidden="true" />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
