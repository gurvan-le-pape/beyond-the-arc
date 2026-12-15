// apps/frontend/shared/components/layout/MapListLayout.tsx
import type { ReactNode } from "react";

import { cn } from "@/shared/utils/cn";

/** The map column's share of the width from `lg`, beside the list's. */
const SPLITS = {
  /** Two fifths to three: a list of rows, which reads at that width. */
  default: "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
  /** One third to two: a table whose columns need the room. */
  "wide-list": "lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]",
} as const;

interface MapListLayoutProps {
  /**
   * What sits above the map in its column and stays at every width: a search
   * or the filters the map drives.
   */
  readonly controls?: ReactNode;
  /** The map and its caption. */
  readonly map: ReactNode;
  /** The list the map indexes. */
  readonly children: ReactNode;
  /**
   * Drop the map below `lg`, for a map that is unusable at phone width and
   * whose list or controls already do the whole job there. Below `lg` the
   * column sits above the list rather than beside it, so a map there pushes
   * the results down a screen.
   */
  readonly hideMapBelowLg?: boolean;
  /** How the width is shared from `lg`. Default: `"default"`. */
  readonly split?: keyof typeof SPLITS;
}

/**
 * A map beside the list it indexes: one column under `lg`, then the map column
 * on the left, at two fifths of the width or a third for a wide table,
 * staying in view while the list scrolls.
 *
 * Every page that pairs a map with a list uses this, so they share one
 * breakpoint, one gap and one sticky offset. The map is capped at `max-w-md`
 * so it never outgrows what it can draw legibly; below `lg` the controls span
 * the list's width above it.
 */
export function MapListLayout({
  controls,
  map,
  children,
  hideMapBelowLg = false,
  split = "default",
}: MapListLayoutProps) {
  return (
    <div className={cn("grid items-start gap-6 lg:gap-8", SPLITS[split])}>
      <div
        className={cn(
          "w-full space-y-4 lg:sticky lg:top-24 lg:mx-auto lg:max-w-md",
          // With nothing else in it, the whole column goes, gap included.
          hideMapBelowLg && !controls && "hidden lg:block",
        )}
      >
        {controls}
        <div
          className={cn(
            "mx-auto w-full max-w-md",
            hideMapBelowLg && "hidden lg:block",
          )}
        >
          {map}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
