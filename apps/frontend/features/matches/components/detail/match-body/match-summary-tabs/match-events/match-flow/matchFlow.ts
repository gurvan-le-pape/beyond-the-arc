// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/matchFlow.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { REGULATION_PERIODS } from "@/features/matches/utils/periods";

import { type Play, type Run, scoringStreaks } from "../plays";

/** Where a period ends on the match's time axis. */
export interface PeriodEnd {
  readonly period: number;
  /** Game seconds from tip-off to the period's buzzer. */
  readonly seconds: number;
}

/**
 * When each period's buzzer sounds, read off the events rather than off
 * period lengths the frontend would have to know: an event's game time plus
 * the time left on its clock lands on its period's buzzer.
 *
 * @param events - the match's events
 * @returns one entry per period with an event, in period order
 */
export function periodEnds(events: readonly MatchEvent[]): PeriodEnd[] {
  const ends = new Map<number, number>();
  for (const event of events) {
    if (ends.has(event.period)) continue;
    ends.set(event.period, event.gameSeconds + event.secondsLeft);
  }
  return [...ends]
    .sort(([a], [b]) => a - b)
    .map(([period, seconds]) => ({ period, seconds }));
}

/**
 * The period buzzers of a match being played: those of the periods it has
 * reached, then those of the regulation periods still to come, each as long
 * as the first. Quarters are of one length within a match, so the time axis
 * spans the whole match from tip-off and fills as it is played. An overtime is
 * added once its first event is.
 *
 * @param events - the match's events so far
 * @returns one entry per period reached or still to come in regulation, in period order
 */
export function livePeriodEnds(events: readonly MatchEvent[]): PeriodEnd[] {
  const ends = periodEnds(events);
  const first = ends[0];
  // `noUncheckedIndexedAccess` is off, so the type hides that a match with no
  // event yet has no first period.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (first === undefined) return ends;
  const upcoming: PeriodEnd[] = [];
  let last = ends[ends.length - 1];
  for (let period = last.period + 1; period <= REGULATION_PERIODS; period++) {
    last = { period, seconds: last.seconds + first.seconds };
    upcoming.push(last);
  }
  return [...ends, ...upcoming];
}

/** The shape of the match, in the figures above the timeline. */
export interface MatchSummary {
  /** The plays that took the lead from the side that had it. */
  readonly leadChanges: number;
  /** The plays that levelled the score, the 0–0 start not included. */
  readonly ties: number;
  /** Each side's biggest lead, in points; 0 for a side that never led. */
  readonly biggestLead: { readonly home: number; readonly away: number };
  /**
   * The most points either side scored in a row, the earliest when two
   * streaks tie, whether or not it reaches `RUN_MIN_POINTS`; `null` in a
   * match without a point.
   */
  readonly bestRun: Run | null;
  /**
   * The play after which the winner led for good: its first basket for a
   * wire-to-wire win. `null` when the match ended level.
   */
  readonly decidingPlay: Play | null;
}

/**
 * Each side's biggest lead over the match.
 *
 * @param plays - the match's plays, in match order
 * @returns the widest lead per side, 0 for a side that never led
 */
function biggestLeads(plays: readonly Play[]): MatchSummary["biggestLead"] {
  const margins = plays.map((play) => play.homeScore - play.awayScore);
  return {
    home: Math.max(0, ...margins),
    away: Math.max(0, ...margins.map((margin) => -margin)),
  };
}

/**
 * The play after which the winner led for good.
 *
 * @param plays - the match's plays, in match order
 * @returns the last play that put the winner ahead; `null` when the match ended level
 */
function findDecidingPlay(plays: readonly Play[]): Play | null {
  const last = plays[plays.length - 1];
  const winner = last ? Math.sign(last.homeScore - last.awayScore) : 0;
  if (winner === 0) return null;

  let deciding: Play | null = null;
  let before = 0;
  for (const play of plays) {
    if (play.scoringSide === undefined) continue;
    const now = Math.sign(play.homeScore - play.awayScore);
    if (now === winner && before !== winner) deciding = play;
    before = now;
  }
  return deciding;
}

/**
 * Sums up the match from its plays.
 *
 * @param plays - the match's plays, in match order, as `groupPlays` returns them
 * @returns the match's figures
 */
export function summarizeMatch(plays: readonly Play[]): MatchSummary {
  const bestRun = scoringStreaks(plays).reduce<Run | null>(
    (best, { side, points }) =>
      points > (best?.points ?? 0) ? { side, points } : best,
    null,
  );

  return {
    leadChanges: plays.filter((play) => play.swing === "leadChange").length,
    ties: plays.filter((play) => play.swing === "tie").length,
    biggestLead: biggestLeads(plays),
    bestRun,
    decidingPlay: findDecidingPlay(plays),
  };
}

/** One step of the score-margin chart: a scoring play and where it falls. */
export interface MarginPoint {
  readonly play: Play;
  /** Game seconds from tip-off to the play. */
  readonly seconds: number;
  /** Home score minus away score once the play is over. */
  readonly margin: number;
}

/**
 * The score margin after each scoring play, against game time.
 *
 * @param plays - the match's plays, in match order
 * @returns one point per scoring play, in match order
 */
export function marginPoints(plays: readonly Play[]): MarginPoint[] {
  return plays
    .filter((play) => play.scoringSide !== undefined)
    .map((play) => ({
      play,
      seconds: play.lead.gameSeconds,
      margin: play.homeScore - play.awayScore,
    }));
}
