// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/match-flow/matchFlow.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";

import {
  AWAY,
  baskets,
  event,
  HOME,
  playsOf,
  TIP_OFF,
} from "../matchEventsFixtures";
import {
  livePeriodEnds,
  marginPoints,
  periodEnds,
  summarizeMatch,
} from "./matchFlow";

describe("periodEnds", () => {
  // An event at the given game time, with its clock, and a timestamp an
  // hour later: stoppages put wall time far ahead of the game clock.
  const clocked = (
    id: number,
    period: number,
    seconds: number,
    secondsLeft: number,
  ): MatchEvent => ({
    ...event(id, EventType.MADE_LAYUP, Role.SHOOTER, 10, HOME, period),
    occurredAt: new Date(Date.parse(TIP_OFF) + 3_600_000).toISOString(),
    gameSeconds: seconds,
    secondsLeft,
  });

  it("puts each buzzer at an event's game time plus its clock", () => {
    expect(
      periodEnds([
        clocked(1, 1, 5, 595),
        clocked(2, 2, 601, 599),
        clocked(3, 5, 2405, 295),
      ]),
    ).toEqual([
      { period: 1, seconds: 600 },
      { period: 2, seconds: 1200 },
      { period: 5, seconds: 2700 },
    ]);
  });

  it("lists the periods in order, whatever order the events come in", () => {
    expect(
      periodEnds([clocked(1, 2, 601, 599), clocked(2, 1, 5, 595)]).map(
        (end) => end.period,
      ),
    ).toEqual([1, 2]);
  });
});

describe("livePeriodEnds", () => {
  const clocked = (period: number, seconds: number, secondsLeft: number) => ({
    ...event(1, EventType.MADE_LAYUP, Role.SHOOTER, 10, HOME, period),
    gameSeconds: seconds,
    secondsLeft,
  });

  it("adds the regulation periods still to come, each as long as the first", () => {
    expect(livePeriodEnds([clocked(1, 5, 475), clocked(2, 500, 460)])).toEqual([
      { period: 1, seconds: 480 },
      { period: 2, seconds: 960 },
      { period: 3, seconds: 1440 },
      { period: 4, seconds: 1920 },
    ]);
  });

  it("adds an overtime only once it has an event", () => {
    const regulation = [clocked(1, 5, 595), clocked(4, 2300, 100)];
    expect(livePeriodEnds(regulation)).toEqual([
      { period: 1, seconds: 600 },
      { period: 4, seconds: 2400 },
    ]);
    expect(livePeriodEnds([...regulation, clocked(5, 2410, 290)])).toEqual([
      { period: 1, seconds: 600 },
      { period: 4, seconds: 2400 },
      { period: 5, seconds: 2700 },
    ]);
  });

  it("has no axis before the first event", () => {
    expect(livePeriodEnds([])).toEqual([]);
  });
});

describe("summarizeMatch", () => {
  it("counts the lead changes and ties the timeline marks", () => {
    const summary = summarizeMatch(
      baskets([HOME, 2], [AWAY, 2], [AWAY, 3], [HOME, 3], [HOME, 2]),
    );
    expect(summary.leadChanges).toBe(2); // 2–5, then 7–5
    expect(summary.ties).toBe(2); // 2–2, 5–5
  });

  it("keeps each side's biggest lead", () => {
    const plays = baskets(
      [HOME, 3],
      [HOME, 2],
      [AWAY, 3],
      [AWAY, 3],
      [AWAY, 3],
    );
    const { biggestLead } = summarizeMatch(plays);
    expect(biggestLead).toEqual({ home: 5, away: 4 });
  });

  it("gives a side that never led a biggest lead of 0", () => {
    expect(summarizeMatch(baskets([HOME, 2])).biggestLead).toEqual({
      home: 2,
      away: 0,
    });
    expect(summarizeMatch(baskets([AWAY, 2])).biggestLead).toEqual({
      home: 0,
      away: 2,
    });
  });

  it("keeps the earliest of the longest streaks, short of a run or not", () => {
    const { bestRun } = summarizeMatch(
      baskets([HOME, 2], [HOME, 3], [AWAY, 3], [AWAY, 2], [HOME, 2]),
    );
    expect(bestRun).toEqual({ side: "home", points: 5 });
  });

  it("finds the play after which the winner led for good", () => {
    const plays = baskets(
      [HOME, 2],
      [AWAY, 3],
      [HOME, 2],
      [HOME, 2],
      [AWAY, 2],
    );
    // 2–0, 2–3, 4–3: home takes the lead it never gives back.
    expect(summarizeMatch(plays).decidingPlay).toBe(plays[2]);
  });

  it("takes the lead back after a tie, and from the first basket wire to wire", () => {
    const plays = baskets([AWAY, 2], [HOME, 2], [AWAY, 3]);
    // 0–2, 2–2, 2–5: the tie means the lead was taken again at 2–5.
    expect(summarizeMatch(plays).decidingPlay).toBe(plays[2]);
    const wire = baskets([AWAY, 2], [AWAY, 3], [HOME, 2]);
    expect(summarizeMatch(wire).decidingPlay).toBe(wire[0]);
  });

  it("has no deciding play when the match ends level", () => {
    expect(
      summarizeMatch(baskets([HOME, 2], [AWAY, 2])).decidingPlay,
    ).toBeNull();
  });
});

describe("marginPoints", () => {
  it("places each scoring play at its game second, with the margin after it", () => {
    const events = [
      {
        ...event(1, EventType.MADE_LAYUP, Role.SHOOTER, 10, HOME, 1),
        gameSeconds: 12,
      },
      {
        ...event(2, EventType.MISSED_LAYUP, Role.SHOOTER, 20, AWAY, 1),
        gameSeconds: 30,
      },
      {
        ...event(3, EventType.MADE_STEP_BACK_THREE, Role.SHOOTER, 20, AWAY, 1),
        gameSeconds: 45,
      },
    ];
    expect(
      marginPoints(playsOf(events)).map(({ seconds, margin }) => [
        seconds,
        margin,
      ]),
    ).toEqual([
      [12, 2],
      [45, -1],
    ]);
  });
});
