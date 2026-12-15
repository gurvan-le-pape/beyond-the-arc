// apps/frontend/shared/hooks/useDebounce.ts
import { useEffect, useState } from "react";

/**
 * How long typing must pause before a search sends its request, for every
 * search box: the combo boxes and quick search through {@link useDebounce},
 * the list filters through `DebouncedSearchField`.
 */
export const SEARCH_DEBOUNCE_MS = 300;

/**
 * A value that follows `value` once it has stopped changing for
 * {@link SEARCH_DEBOUNCE_MS}. For a search whose text React Aria already holds
 * (a combo box), so only the query needs to wait.
 *
 * @param value - the value to follow
 * @returns `value` as it was when it last settled
 */
export function useDebounce<T>(value: T): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(handler);
    };
  }, [value]);

  return debouncedValue;
}
