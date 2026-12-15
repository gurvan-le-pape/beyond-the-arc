// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/sides.tsx
import type { ReactNode } from "react";

/** One side of the match, as the play-by-play colours it. */
export type Side = "home" | "away";

/** Each side's team name, as the play-by-play labels it. */
export type TeamNames = Readonly<Record<Side, string>>;

/**
 * Each side's theme colours as classes: `ink` for its text, `solid` for a
 * mark or stripe, `tint` for a band behind its text. Written out in full so
 * Tailwind finds them.
 */
export const SIDE_TONE = {
  home: { ink: "text-ink-home", solid: "bg-solid-home", tint: "bg-tint-home" },
  away: { ink: "text-ink-away", solid: "bg-solid-away", tint: "bg-tint-away" },
} as const satisfies Record<Side, Record<string, string>>;

/**
 * `t.rich` renderers for a two-team message: `<h>` wraps the home team's
 * share and `<a>` the away team's, each in its side's colour.
 */
export const SIDE_CHUNKS = {
  h: (chunks: ReactNode) => (
    <span className={`font-semibold ${SIDE_TONE.home.ink}`}>{chunks}</span>
  ),
  a: (chunks: ReactNode) => (
    <span className={`font-semibold ${SIDE_TONE.away.ink}`}>{chunks}</span>
  ),
};
