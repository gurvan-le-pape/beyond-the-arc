// apps/frontend/shared/components/forms/DebouncedSearchField.tsx
"use client";

import { useEffect, useRef, useState } from "react";

import { SEARCH_DEBOUNCE_MS } from "@/shared/hooks/useDebounce";

import {
  SearchField,
  type SearchFieldName,
  type SearchFieldProps,
} from "./SearchField";

export type DebouncedSearchFieldProps = SearchFieldName &
  Omit<SearchFieldProps, "value" | "onChange" | keyof SearchFieldName> & {
    readonly value: string;
    /** The text, once typing has settled for `SEARCH_DEBOUNCE_MS`. */
    readonly onChange: (value: string) => void;
  };

/**
 * A `SearchField` that reports its text only once typing settles, for a search
 * that sends a request.
 *
 * It debounces the callback rather than the value, as `useDebounce` does,
 * because changing `value` from outside **cancels any pending callback**. That is what
 * makes a "reset all" hold: without it the timer armed a moment earlier would
 * still fire and re-apply the filter the user had just cleared.
 *
 * Clearing, by the button or Escape, reports `""` at once, so it feels instant
 * while typing stays cheap.
 */
export function DebouncedSearchField({
  value: externalValue,
  onChange,
  onClear,
  ...props
}: DebouncedSearchFieldProps) {
  const [localValue, setLocalValue] = useState(externalValue);
  const [lastExternalValue, setLastExternalValue] = useState(externalValue);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Adjusted during render rather than in an effect, which would render once
  // with the stale text first.
  if (externalValue !== lastExternalValue) {
    setLastExternalValue(externalValue);
    setLocalValue(externalValue);
    clearTimeout(timeoutRef.current);
  }

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  const handleChange = (value: string) => {
    setLocalValue(value);
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => onChange(value), SEARCH_DEBOUNCE_MS);
  };

  // React Aria reports the emptied text through onChange first, which arms the
  // timer; clearing cancels it and reports at once.
  const handleClear = () => {
    clearTimeout(timeoutRef.current);
    onChange("");
    onClear?.();
  };

  return (
    <SearchField
      {...props}
      value={localValue}
      onChange={handleChange}
      onClear={handleClear}
    />
  );
}
