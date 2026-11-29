// src/frontend/shared/components/table/variants.ts
import { cva } from "class-variance-authority";

/**
 * Table presentation, as typed variants rather than class strings passed in
 * from call sites — the pattern the rest of the design system already uses
 * (see primitives/Button.tsx, primitives/Card.tsx).
 *
 * Private to the table module: nothing here is exported from the barrel.
 */

// ---------------------------------------------------------------------------
// Blocks shared by `th` and `td`
//
// Written once so a column's header and its body cells cannot disagree.
// ---------------------------------------------------------------------------

const align = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const;

/** Cell padding, in three steps so a wide table can tighten gradually. */
const density = {
  comfortable: "px-4 py-3.5",
  cozy: "px-3 py-2.5",
  compact: "px-2 py-1.5",
} as const;

/**
 * Kept separate from `density` so a table can be dense without being forced
 * onto one line, or roomy and still nowrap.
 */
const wrap = {
  true: "",
  false: "overflow-hidden whitespace-nowrap",
} as const;

const width = {
  auto: "",
  icon: "w-8",
  fit: "w-px whitespace-nowrap",
} as const;

/**
 * Tabular figures for numeric columns: the default font's digits have
 * different widths, so without this a column of numbers is ragged.
 */
const numeric = {
  true: "tabular-nums",
  false: "",
} as const;

/**
 * The lead column, pinned while the rest of the table scrolls sideways.
 *
 * It needs an opaque background, or the scrolled columns show through it;
 * `bg-surface-own` matches whatever container the table sits in. Its right
 * edge is a box-shadow, not a border: under `border-collapse: collapse` the
 * table paints cell borders, so a `border-r` would stay put while the cell
 * scrolls.
 */
const stickyLead = {
  true: "sticky left-0 z-raised bg-surface-own shadow-[1px_0_0_0_rgb(var(--color-divide))]",
  false: "",
} as const;

/** Vertical rule fencing off a group of columns, e.g. the shooting splits. */
const divider = {
  none: "",
  left: "border-l border-divide",
  right: "border-r border-divide",
  both: "border-x border-divide",
} as const;

/**
 * The width from which a column shows. `sm` drops it on phones, for a table
 * whose secondary columns would otherwise push it past the screen's width.
 */
const from = {
  all: "",
  sm: "hidden sm:table-cell",
} as const;

// ---------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------

/**
 * One frame for every table — no variants, hence no cva. A border marks where
 * the table ends whatever sits around it: a heading, filters, a card, or
 * nothing, and on a phone it shows where the horizontal scroller stops.
 *
 * Applied to the scroll container, not the `<table>`: the container is what
 * bounds a table wider than the viewport, and its `overflow` clips the rows to
 * the rounded corners, which a radius on `<table>` does not. The radius is the
 * `Card`'s.
 */
export const TABLE_FRAME = "border border-divide rounded-card";

/**
 * One header treatment for every table — no variants, hence no cva. No fill:
 * the header separates itself with the `overline` type style over the same
 * hairline the rows use.
 */
export const TABLE_HEADER = "border-b border-divide";

/**
 * Rows carry no banding and no border: separation is the `divide-y` on
 * `TableBody` alone. A `border-b` here would double the rule between rows and
 * leave one under the last row.
 */
export const rowVariants = cva("transition-colors duration-150", {
  variants: {
    /**
     * A row that navigates. `relative` is the containing block for the
     * stretched row link; hover is here rather than on its own axis because
     * hover feedback exists to signal interactivity, so the two must not be
     * able to drift apart.
     */
    interactive: { true: "relative hover:bg-surface-inset", false: "" },
  },
  defaultVariants: { interactive: false },
});

/**
 * Stretched row link. `<a>` cannot wrap `<tr>`, so the lead cell's content
 * becomes the anchor and its ::after covers the whole row — one tab stop per
 * row, a focus ring around the entire row, and real link behaviour: Enter,
 * middle-click, open-in-new-tab and a status-bar URL.
 *
 * Do not combine with `wrap={false}`: the cells' `overflow-hidden` would clip
 * the overlay back to the lead cell.
 */
export const ROW_LINK =
  "after:absolute after:inset-0 after:content-[''] focus-ring-overlay";

/**
 * A link occupying one cell, for the tables the stretched row link cannot
 * serve — `wrap={false}` clips the overlay and `stickyLead` mispositions it, so
 * the props type forbids `getRowHref` alongside either. Those tables still need
 * *some* real navigation, and a plain in-cell link is it.
 *
 * Prefer `getRowHref` when the table can take it: the whole row is the
 * better target. `focus-ring-inset`, because an outline drawn outside the link
 * would be clipped by the cell's `overflow-hidden`.
 */
export const CELL_LINK =
  "rounded transition-colors duration-150 hover:text-ink-primary focus-ring-inset";

export const headVariants = cva("", {
  variants: { align, density, wrap, width, divider, numeric, stickyLead, from },
  defaultVariants: {
    align: "left",
    density: "comfortable",
    wrap: true,
    width: "auto",
    divider: "none",
    numeric: false,
    stickyLead: false,
    from: "all",
  },
});

export const headInnerVariants = cva("flex items-center gap-2", {
  variants: {
    align: {
      left: "justify-start",
      center: "justify-center",
      right: "justify-end",
    },
  },
  defaultVariants: { align: "left" },
});

export const cellVariants = cva("text-sm text-text-emphasis", {
  variants: {
    align,
    density,
    wrap,
    width,
    divider,
    numeric,
    stickyLead,
    from,
    /** The one column a table is *about* — a rank, a total. */
    emphasis: { true: "font-bold text-text-heading", false: "" },
  },
  defaultVariants: {
    align: "left",
    density: "comfortable",
    wrap: true,
    width: "auto",
    divider: "none",
    numeric: false,
    stickyLead: false,
    from: "all",
    emphasis: false,
  },
});
