// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/event-timeline/periods.ts
import type { MatchDetail } from "@/features/matches/types/MatchDetail";

import type { Play } from "../plays";

/** One period's run of the plays the timeline shows, in display order. */
export interface PeriodPlays {
  readonly period: number;
  readonly plays: Play[];
}

/**
 * Splits the plays the timeline shows into one run per period.
 *
 * Works on the filtered, possibly reversed list: a period's plays are
 * contiguous either way, so the runs come out in display order.
 *
 * @param plays - the plays to show, in display order
 * @returns one entry per period that has a play to show; empty when none does
 */
export function groupByPeriod(plays: readonly Play[]): PeriodPlays[] {
  const groups: PeriodPlays[] = [];
  for (const play of plays) {
    const last = groups[groups.length - 1];
    if (last?.period === play.period) last.plays.push(play);
    else groups.push({ period: play.period, plays: [play] });
  }
  return groups;
}

/** A period's own points per side, and the match score at its buzzer. */
export interface PeriodScore {
  readonly home: number;
  readonly away: number;
  readonly homeTotal: number;
  readonly awayTotal: number;
}

/**
 * Each period's score with the running total at its buzzer, keyed by period.
 *
 * @param periodScores - the match's points per period, in order, as the API sends them
 * @returns the score of each period, keyed by its 1-based number
 */
export function scorePeriods(
  periodScores: MatchDetail["periodScores"],
): Map<number, PeriodScore> {
  const scores = new Map<number, PeriodScore>();
  let homeTotal = 0;
  let awayTotal = 0;
  for (const { period, home, away } of periodScores) {
    homeTotal += home;
    awayTotal += away;
    scores.set(period, { home, away, homeTotal, awayTotal });
  }
  return scores;
}
