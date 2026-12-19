// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/plays.ts
import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import {
  getEventStyle,
  getTeamIdFromEvent,
} from "@/features/matches/utils/eventHelpers";
import { EventCategory } from "@/shared/constants/eventCategories";
import { EventType } from "@/shared/constants/eventTypes";

import type { Side } from "./sides";

/** An event with the running score after it and its side. */
export type ScoredMatchEvent = MatchEvent & {
  readonly homeScore: number;
  readonly awayScore: number;
  /** The side whose player the event is about; `undefined` for neither. */
  readonly side: Side | undefined;
};

/**
 * Each event with the score after it, in one pass: a made shot adds its
 * points to the side whose team made it.
 *
 * @param events - the match's events, in order
 * @param homeTeamId - the home side's team id
 * @param awayTeamId - the away side's team id
 * @returns the events, in the same order, with score and side
 */
export function scoreEvents(
  events: readonly MatchEvent[],
  homeTeamId: number,
  awayTeamId: number,
): ScoredMatchEvent[] {
  let homeScore = 0;
  let awayScore = 0;

  return events.map((event) => {
    const { points } = getEventStyle(event.eventType);
    const teamId = getTeamIdFromEvent(event);
    let side: Side | undefined;
    if (teamId === homeTeamId) side = "home";
    else if (teamId === awayTeamId) side = "away";

    if (side === "home") homeScore += points;
    if (side === "away") awayScore += points;

    return { ...event, homeScore, awayScore, side };
  });
}

// The fouls whose free throws are shot at the same instant, and so belong in
// the same row.
const FOULS_WITH_FREE_THROWS: ReadonlySet<string> = new Set([
  EventType.THREE_POINT_SHOOTING_FOUL,
  EventType.TWO_POINT_EXT_SHOOTING_FOUL,
  EventType.TWO_POINT_INT_SHOOTING_FOUL,
  EventType.THREE_POINT_AND_1,
  EventType.TWO_POINT_EXT_AND_1,
  EventType.TWO_POINT_INT_AND_1,
]);
export const FREE_THROWS: ReadonlySet<string> = new Set([
  EventType.FREE_THROW_MADE,
  EventType.FREE_THROW_MISSED,
]);

export const REBOUNDS: ReadonlySet<string> = new Set([
  EventType.OFFENSIVE_REBOUND,
  EventType.DEFENSIVE_REBOUND,
]);

/**
 * Whether an event leaves the ball loose for a rebound: a missed shot or free
 * throw, or a block, which the engine writes as one event with no miss.
 *
 * @param event - the event to test
 * @returns true for a miss or a block
 */
function missesTheBasket(event: ScoredMatchEvent): boolean {
  return (
    event.eventType === EventType.BLOCKED_SHOT ||
    getEventStyle(event.eventType).eventCategory === EventCategory.MISS
  );
}

/**
 * One jump to a play. Each jump is a new object, so jumping to the same play
 * again still scrolls to it and restarts its highlight.
 */
export interface PlayReveal {
  /** The lead event id of the play jumped to. */
  readonly playId: number;
}

/**
 * One row of the timeline: an event, and the events at the same instant that
 * only complete it.
 */
export interface Play {
  /** The event the row is about: its type gives the row's label and icon. */
  readonly lead: ScoredMatchEvent;
  /**
   * The free throws after a shooting foul or an and-one, the rebound after a
   * miss or a block (after the last free throw, when it was missed), or the
   * other substitutions one team made at once. Empty for an event on its own.
   */
  readonly followers: readonly ScoredMatchEvent[];
  readonly period: number;
  /** The score once the whole play is over. */
  readonly homeScore: number;
  readonly awayScore: number;
  /**
   * The side the play belongs to: the free-throw shooter's after a foul, so a
   * shooting foul sits with the team it scored for, and the shooter's for a
   * miss, whoever rebounds it.
   */
  readonly side: Side | undefined;
  /** The play's first made shot or free throw; `undefined` when nobody scored. */
  readonly scorer: ScoredMatchEvent | undefined;
  /** The side that scored in the play; `undefined` when nobody did. */
  readonly scoringSide: Side | undefined;
  /**
   * What the play did to the lead: took it from the side that had it, or
   * levelled the score. `null` for a play that did neither, including the
   * first basket of the match, which takes a lead nobody had.
   */
  readonly swing: "leadChange" | "tie" | null;
  /**
   * The run this play's basket closed, when it is the last basket of one:
   * `RUN_MIN_POINTS` or more points in a row by one side. `null` otherwise.
   */
  readonly runEnded: Run | null;
}

/** Points scored in a row by one side, with nothing scored by the other. */
export interface Run {
  readonly side: Side;
  readonly points: number;
}

/**
 * The shortest scoring streak the timeline calls a run. Commentary starts
 * naming one around 7–0; below that, a few baskets in a row are just the
 * game going back and forth.
 */
export const RUN_MIN_POINTS = 7;

/**
 * Whether `next` completes the play `lead` opens.
 *
 * A rebound completes the miss or block right before it, a second or more
 * later on the game clock: the ball is in the air in between, and nothing
 * else can happen. A free throw completes a foul that awards it, and another
 * substitution by the same team completes the first, at the same moment of
 * the game clock: a trip to the line takes no game time, however long it
 * takes on the wall clock, so that comparison is by game second.
 *
 * @param lead - the event opening the play
 * @param last - the play's latest event so far, `lead` itself at first
 * @param next - the event right after the play so far
 * @returns true when `next` belongs in the same row
 */
function completes(
  lead: ScoredMatchEvent,
  last: ScoredMatchEvent,
  next: ScoredMatchEvent,
): boolean {
  if (REBOUNDS.has(next.eventType)) {
    return next.period === last.period && missesTheBasket(last);
  }
  if (next.gameSeconds !== lead.gameSeconds) return false;
  if (FOULS_WITH_FREE_THROWS.has(lead.eventType)) {
    return FREE_THROWS.has(next.eventType);
  }
  return (
    lead.eventType === EventType.SUBSTITUTION &&
    next.eventType === EventType.SUBSTITUTION &&
    next.side === lead.side
  );
}

/**
 * Folds the scored events into the timeline's rows: a shooting foul or an
 * and-one with its free throws, a miss or a block with its rebound,
 * simultaneous substitutions by one team, and every other event on its own.
 *
 * @param events - every scored event of the match, in match order
 * @returns the plays, in match order; every event is in exactly one
 */
export function groupPlays(events: readonly ScoredMatchEvent[]): Play[] {
  const plays: Play[] = [];
  let index = 0;
  while (index < events.length) {
    const lead = events[index];
    const followers: ScoredMatchEvent[] = [];
    index += 1;
    let last = lead;
    while (index < events.length && completes(lead, last, events[index])) {
      last = events[index];
      followers.push(last);
      index += 1;
    }

    const scorer = [lead, ...followers].find(
      (event) =>
        getEventStyle(event.eventType).eventCategory === EventCategory.MADE,
    );
    plays.push({
      lead,
      followers,
      period: lead.period,
      homeScore: last.homeScore,
      awayScore: last.awayScore,
      side:
        followers.find((event) => FREE_THROWS.has(event.eventType))?.side ??
        lead.side,
      scorer,
      scoringSide: scorer?.side,
      swing: null,
      runEnded: null,
    });
  }
  return markSwingsAndRuns(plays);
}

/** A streak of points by one side, and the play of its last basket. */
export interface ScoringStreak extends Run {
  readonly last: Play;
}

/**
 * Every streak of the match, however short: the points one side scored
 * before the other scored again. A basket and its free throws in one play
 * add up, and the last streak is closed by the end of the match.
 *
 * @param plays - the match's plays, in match order
 * @returns the streaks, in match order
 */
export function scoringStreaks(plays: readonly Play[]): ScoringStreak[] {
  const streaks: { side: Side; points: number; last: Play }[] = [];
  let total = 0;
  for (const play of plays) {
    const after = play.homeScore + play.awayScore;
    const points = after - total;
    total = after;
    if (play.scoringSide === undefined) continue;

    const open = streaks[streaks.length - 1];
    if (open?.side === play.scoringSide) {
      open.points += points;
      open.last = play;
    } else {
      streaks.push({ side: play.scoringSide, points, last: play });
    }
  }
  return streaks;
}

/**
 * Fills in each play's `swing` and `runEnded`, walking the match in order.
 *
 * @param plays - the match's plays, in match order, with neither field set
 * @returns the same plays, in the same order, with both fields set
 */
function markSwingsAndRuns(plays: readonly Play[]): Play[] {
  const swings = new Map<Play, Play["swing"]>();
  let leader = 0;
  for (const play of plays) {
    if (play.scoringSide === undefined) continue;
    const now = Math.sign(play.homeScore - play.awayScore);
    if (now === 0) swings.set(play, "tie");
    else if (leader !== 0 && now !== leader) swings.set(play, "leadChange");
    if (now !== 0) leader = now;
  }

  const runs = new Map<Play, Run>();
  for (const { side, points, last } of scoringStreaks(plays)) {
    if (points >= RUN_MIN_POINTS) runs.set(last, { side, points });
  }

  return plays.map((play) => ({
    ...play,
    swing: swings.get(play) ?? null,
    runEnded: runs.get(play) ?? null,
  }));
}
