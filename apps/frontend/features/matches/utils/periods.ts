// apps/frontend/features/matches/utils/periods.ts

/** How many periods a match has before overtime: four quarters. */
export const REGULATION_PERIODS = 4;

/**
 * Which overtime a period is.
 *
 * @param period - 1-based period, as the API numbers it
 * @returns 1 for the first overtime, 2 for the second…; `null` for a regulation quarter
 */
export function overtimeNumber(period: number): number | null {
  return period > REGULATION_PERIODS ? period - REGULATION_PERIODS : null;
}
