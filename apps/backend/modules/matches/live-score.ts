// apps/backend/modules/matches/live-score.ts
import type { PeriodScoreDto } from "./dto/matches.response.dto";

/** One period of a live match, as the live-score query adds it up. */
export interface LivePeriodRow {
  readonly matchId: number;
  readonly period: number;
  readonly home: number;
  readonly away: number;
}

/** A live match's score so far: the total and each period begun. */
export interface LiveScore {
  readonly home: number;
  readonly away: number;
  readonly periods: PeriodScoreDto[];
}

/**
 * Folds the live-score query's rows into each match's score.
 *
 * @param rows - one row per match and period begun, in period order
 * @returns each match's score, by id; a match with no row is absent
 */
export function foldLiveScores(
  rows: readonly LivePeriodRow[],
): Map<number, LiveScore> {
  const scores = new Map<number, LiveScore>();
  for (const { matchId, period, home, away } of rows) {
    const score = scores.get(matchId) ?? { home: 0, away: 0, periods: [] };
    scores.set(matchId, {
      home: score.home + home,
      away: score.away + away,
      periods: [...score.periods, { period, home, away }],
    });
  }
  return scores;
}
