// apps/backend/modules/matches/match-period.ts

/** A quarter's length in seconds. */
export const QUARTER_SECONDS = 600;
/** Regulation quarters; periods after these are overtimes. */
export const REGULATION_QUARTERS = 4;
/** An overtime period's length in seconds. */
export const OVERTIME_SECONDS = 300;

const REGULATION_SECONDS = QUARTER_SECONDS * REGULATION_QUARTERS;

/** Where an event falls on the game clock. */
export interface MatchClock {
  /** 1–4 for the quarters, 5 for the first overtime, 6 for the second… */
  readonly period: number;
  /** Whole seconds left in the period, as a scoreboard counts them down. */
  readonly secondsLeft: number;
}

/**
 * Seconds of game time from tip-off to the buzzer that ends a period.
 *
 * @param period - 1-based period
 * @returns the buzzer's offset from tip-off
 */
function periodEndSeconds(period: number): number {
  if (period <= REGULATION_QUARTERS) return period * QUARTER_SECONDS;
  return REGULATION_SECONDS + (period - REGULATION_QUARTERS) * OVERTIME_SECONDS;
}

/**
 * Game-clock seconds from tip-off to a moment of a period.
 *
 * @param clock - the period, and the whole seconds left in it
 * @returns the seconds played from tip-off to that moment
 */
export function gameSecondsOf(clock: MatchClock): number {
  return periodEndSeconds(clock.period) - clock.secondsLeft;
}
