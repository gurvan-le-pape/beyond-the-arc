// apps/frontend/features/matches/components/detail/live-matchup/liveStatus.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventType } from "@/shared/constants/eventTypes";

/** The period whose end is half-time. */
const HALF_TIME_PERIOD = 2;

/**
 * Where a match being played stands, as its header line says it:
 *
 * - `tipOff` — live, but no event yet;
 * - `break` — between two periods, `halfTime` after the second;
 * - `running` — in a period, at the clock of its latest event.
 */
export type LiveStatus =
  | { readonly kind: "tipOff" }
  | {
      readonly kind: "break";
      readonly period: number;
      readonly halfTime: boolean;
    }
  | {
      readonly kind: "running";
      readonly period: number;
      readonly secondsLeft: number;
    };

/**
 * The status of a match being played, read off its latest event.
 *
 * The clock is the latest event's, not one counted down in the browser: the
 * game clock stops for fouls, timeouts and free throws, and only the events
 * say when.
 *
 * @param events - the match's events, in order
 * @returns the match's status
 */
export function liveStatus(events: readonly MatchEvent[]): LiveStatus {
  // `noUncheckedIndexedAccess` is off, so the cast says what the type hides:
  // a match with no event yet has no latest one.
  const latest = events[events.length - 1] as MatchEvent | undefined;
  if (latest === undefined) return { kind: "tipOff" };
  if (latest.eventType === EventType.QUARTER_END) {
    return {
      kind: "break",
      period: latest.period,
      halfTime: latest.period === HALF_TIME_PERIOD,
    };
  }
  return {
    kind: "running",
    period: latest.period,
    secondsLeft: latest.secondsLeft,
  };
}
