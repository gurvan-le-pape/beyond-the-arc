// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/plays.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";
import { take } from "@/testing/take";

import {
  AWAY,
  baskets,
  event,
  EVENTS,
  HOME,
  playsOf,
} from "./matchEventsFixtures";
import { RUN_MIN_POINTS, scoreEvents } from "./plays";

describe("scoreEvents", () => {
  it("carries the score after each event, counting made shots only", () => {
    const scored = scoreEvents(EVENTS, HOME, AWAY);
    expect(scored.map((e) => [e.homeScore, e.awayScore])).toEqual([
      [2, 0],
      [2, 3],
      [2, 3],
      [2, 3],
      [4, 3],
    ]);
  });

  it("counts a free throw as 1 and a missed three as nothing", () => {
    const scored = scoreEvents(
      [
        event(1, EventType.FREE_THROW_MADE, Role.SHOOTER, 10, HOME, 1),
        event(2, EventType.MISSED_STEP_BACK_THREE, Role.SHOOTER, 20, AWAY, 1),
        event(3, EventType.FREE_THROW_MISSED, Role.SHOOTER, 20, AWAY, 1),
      ],
      HOME,
      AWAY,
    );
    expect(scored.map((e) => [e.homeScore, e.awayScore])).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
  });

  it("attributes each event to its team", () => {
    const scored = scoreEvents(EVENTS, HOME, AWAY);
    expect(scored.map((e) => e.side)).toEqual([
      "home",
      "away",
      "home",
      "away",
      "home",
    ]);
  });
});

describe("groupPlays", () => {
  // An event with several players, `seconds` of game time after tip-off.
  function play(
    id: number,
    eventType: string,
    seconds: number,
    players: [string, number, number][],
  ): MatchEvent {
    return eventOf({
      id,
      type: eventType,
      period: 4,
      at: seconds,
      players: players.map(([role, playerId, teamId]) => ({
        role,
        id: playerId,
        teamId,
      })),
    });
  }
  const shape = (events: MatchEvent[]) =>
    playsOf(events).map((p) => [p.lead.id, p.followers.map((f) => f.id)]);

  // Taken from match 604265: a shooting foul by the away side, two free
  // throws by the home shooter, then the inbound, in one second and a
  // millisecond apart, as the simulator stamps them.
  const tripToTheLine = [
    play(1, EventType.TWO_POINT_EXT_SHOOTING_FOUL, 2196, [
      [Role.SHOOTER, 6, HOME],
      [Role.FOULER, 5, AWAY],
    ]),
    play(2, EventType.FREE_THROW_MADE, 2196.001, [[Role.SHOOTER, 6, HOME]]),
    play(3, EventType.FREE_THROW_MISSED, 2196.002, [[Role.SHOOTER, 6, HOME]]),
    play(4, EventType.INBOUND, 2196.003, [[Role.SHOOTER, 2, AWAY]]),
  ];

  it("folds a shooting foul's free throws into it, but not the inbound", () => {
    expect(shape(tripToTheLine)).toEqual([
      [1, [2, 3]],
      [4, []],
    ]);
  });

  it("gives the play the score after its last free throw, and to the shooter", () => {
    const [foul] = playsOf(tripToTheLine);
    expect([foul?.homeScore, foul?.awayScore]).toEqual([1, 0]);
    expect(foul?.side).toBe("home");
    expect(foul?.scoringSide).toBe("home");
  });

  // Taken from match 326: a miss, then the rebound two seconds later on the
  // game clock, while the ball was in the air.
  const missAndRebound = [
    play(1, EventType.MISSED_STEP_BACK_THREE, 188, [[Role.SHOOTER, 6, HOME]]),
    play(2, EventType.DEFENSIVE_REBOUND, 190, [[Role.REBOUNDER, 5, AWAY]]),
    play(3, EventType.MISSED_LAYUP, 205, [[Role.SHOOTER, 5, AWAY]]),
  ];

  it("folds a rebound into the miss before it, seconds later on the clock", () => {
    expect(shape(missAndRebound)).toEqual([
      [1, [2]],
      [3, []],
    ]);
  });

  it("keeps a miss with the shooter's side, whoever rebounds it", () => {
    const [miss] = playsOf(missAndRebound);
    expect(miss?.side).toBe("home");
    expect(miss?.scoringSide).toBeUndefined();
  });

  it("folds a rebound into a block, which is the miss's only event", () => {
    expect(
      shape([
        play(1, EventType.BLOCKED_SHOT, 385, [
          [Role.BLOCKER, 5, AWAY],
          [Role.BLOCKED, 6, HOME],
        ]),
        play(2, EventType.DEFENSIVE_REBOUND, 387, [[Role.REBOUNDER, 4, AWAY]]),
      ]),
    ).toEqual([[1, [2]]]);
  });

  it("folds a rebound into a trip to the line only when the last free throw missed", () => {
    const rebound = play(5, EventType.OFFENSIVE_REBOUND, 2198, [
      [Role.REBOUNDER, 6, HOME],
    ]);
    expect(shape([...tripToTheLine.slice(0, 3), rebound])).toEqual([
      [1, [2, 3, 5]],
    ]);
    const lastMade = [
      take(tripToTheLine, 3)[0],
      take(tripToTheLine, 3)[2],
      play(2, EventType.FREE_THROW_MADE, 2196.003, [[Role.SHOOTER, 6, HOME]]),
      rebound,
    ];
    expect(shape(lastMade)).toEqual([
      [1, [3, 2]],
      [5, []],
    ]);
  });

  it("leaves a rebound on its own after anything but a miss", () => {
    expect(
      shape([
        play(1, EventType.MISSED_LAYUP, 196, [[Role.SHOOTER, 6, HOME]]),
        play(2, EventType.SUBSTITUTION, 196, [
          [Role.ENTERING_PLAYER, 7, AWAY],
          [Role.EXITING_PLAYER, 8, AWAY],
        ]),
        play(3, EventType.OFFENSIVE_REBOUND, 199, [[Role.REBOUNDER, 6, HOME]]),
      ]),
    ).toEqual([
      [1, []],
      [2, []],
      [3, []],
    ]);
  });

  it("does not fold a rebound into a miss of the period before", () => {
    const miss = play(1, EventType.MISSED_LAYUP, 600, [
      [Role.SHOOTER, 6, HOME],
    ]);
    const rebound = {
      ...play(2, EventType.DEFENSIVE_REBOUND, 601, [[Role.REBOUNDER, 5, AWAY]]),
      period: 5,
    };
    expect(shape([miss, rebound])).toEqual([
      [1, []],
      [2, []],
    ]);
  });

  it("folds an and-one's free throw into it", () => {
    expect(
      shape([
        play(1, EventType.TWO_POINT_EXT_AND_1, 2372, [
          [Role.SHOOTER, 2, HOME],
          [Role.FOULER, 3, AWAY],
        ]),
        play(2, EventType.FREE_THROW_MADE, 2372.001, [[Role.SHOOTER, 2, HOME]]),
      ]),
    ).toEqual([[1, [2]]]);
  });

  it("folds one team's simultaneous substitutions, not the other team's", () => {
    const sub = (id: number, teamId: number, seconds = 2190) =>
      play(id, EventType.SUBSTITUTION, seconds, [
        [Role.EXITING_PLAYER, id * 10, teamId],
        [Role.ENTERING_PLAYER, id * 10 + 1, teamId],
      ]);
    expect(
      shape([sub(1, AWAY), sub(2, AWAY), sub(3, HOME), sub(4, HOME, 2200)]),
    ).toEqual([
      [1, [2]],
      [3, []],
      [4, []],
    ]);
  });

  it("folds a substitution with substitutions only, even in the same second", () => {
    const sub = (id: number) =>
      play(id, EventType.SUBSTITUTION, 2190, [
        [Role.EXITING_PLAYER, id * 10, AWAY],
        [Role.ENTERING_PLAYER, id * 10 + 1, AWAY],
      ]);
    const badPass = (id: number) =>
      play(id, EventType.BAD_PASS, 2190, [[Role.SHOOTER, 7, AWAY]]);
    expect(shape([sub(1), badPass(2), badPass(3), sub(4)])).toEqual([
      [1, []],
      [2, []],
      [3, []],
      [4, []],
    ]);
  });

  it("leaves a free throw at another instant on its own", () => {
    expect(
      shape([
        play(1, EventType.THREE_POINT_SHOOTING_FOUL, 2600, [
          [Role.SHOOTER, 5, AWAY],
          [Role.FOULER, 9, HOME],
        ]),
        play(2, EventType.FREE_THROW_MADE, 2601, [[Role.SHOOTER, 5, AWAY]]),
      ]),
    ).toEqual([
      [1, []],
      [2, []],
    ]);
  });

  it("has no scoring side when every free throw missed", () => {
    const [foul] = playsOf([
      take(tripToTheLine, 3)[0],
      play(2, EventType.FREE_THROW_MISSED, 2196.001, [[Role.SHOOTER, 6, HOME]]),
    ]);
    expect(foul?.scoringSide).toBe(undefined);
    expect(foul?.side).toBe("home");
  });
});

describe("lead changes, ties and runs", () => {
  it("marks the basket that takes the lead from the other side, and a tie", () => {
    const plays = baskets([HOME, 2], [AWAY, 2], [AWAY, 3], [HOME, 3]);
    expect(plays.map((p) => p.swing)).toEqual([
      null, // 2–0 takes a lead nobody had
      "tie", // 2–2
      "leadChange", // 2–5
      "tie", // 5–5
    ]);
  });

  it("does not mark a basket that only stretches a lead", () => {
    expect(baskets([HOME, 2], [HOME, 2]).map((p) => p.swing)).toEqual([
      null,
      null,
    ]);
  });

  // Taken from match 604265, late in Q4: the away side scores four baskets
  // in a row, 64–59 to 64–67, before the home side answers.
  it("marks the last basket of a run, once the other side scores", () => {
    const plays = baskets(
      [AWAY, 2],
      [AWAY, 2],
      [AWAY, 2],
      [AWAY, 2],
      [HOME, 2],
    );
    expect(plays.map((p) => p.runEnded)).toEqual([
      null,
      null,
      null,
      { side: "away", points: 8 },
      null,
    ]);
  });

  it("closes a run at the end of the match", () => {
    const plays = baskets([HOME, 2], [AWAY, 3], [AWAY, 2], [AWAY, 2]);
    expect(plays[plays.length - 1]?.runEnded).toEqual({
      side: "away",
      points: 7,
    });
  });

  it(`does not call fewer than ${RUN_MIN_POINTS} points in a row a run`, () => {
    const plays = baskets([AWAY, 3], [AWAY, 3], [HOME, 2]);
    expect(plays.every((p) => p.runEnded === null)).toBe(true);
  });

  it("is not broken by a play that scores nothing", () => {
    const plays = playsOf([
      event(1, EventType.MADE_STEP_BACK_THREE, Role.SHOOTER, 20, AWAY, 4),
      event(2, EventType.MISSED_LAYUP, Role.SHOOTER, 10, HOME, 4),
      event(3, EventType.MADE_STEP_BACK_THREE, Role.SHOOTER, 20, AWAY, 4),
      event(4, EventType.MADE_LAYUP, Role.SHOOTER, 20, AWAY, 4),
    ]);
    expect(plays[plays.length - 1]?.runEnded).toEqual({
      side: "away",
      points: 8,
    });
  });
});
