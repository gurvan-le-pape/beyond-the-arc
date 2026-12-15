// apps/frontend/features/organizations/hooks/useMapHighlight.ts
"use client";

import { useState } from "react";

/**
 * The shape a map and its list light up together: hovering or focusing a row
 * highlights its shape, and the map reports the shape under the pointer.
 *
 * @returns `highlighted` and `setHighlighted`, for the map, and `rowProps`,
 *   the four handlers a row spreads onto its link
 */
export function useMapHighlight() {
  const [highlighted, setHighlighted] = useState<string | null>(null);

  const rowProps = (code: string | null | undefined) => ({
    onMouseEnter: () => setHighlighted(code ?? null),
    onMouseLeave: () => setHighlighted(null),
    onFocus: () => setHighlighted(code ?? null),
    onBlur: () => setHighlighted(null),
  });

  return { highlighted, setHighlighted, rowProps };
}

/** The handlers `useMapHighlight`'s `rowProps` gives a row. */
export type MapHighlightRowProps = ReturnType<
  ReturnType<typeof useMapHighlight>["rowProps"]
>;
