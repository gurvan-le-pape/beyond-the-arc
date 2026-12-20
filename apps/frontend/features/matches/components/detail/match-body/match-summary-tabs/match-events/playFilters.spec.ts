// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/match-events/playFilters.spec.ts
import { describe, expect, it } from "vitest";

import { Quarter } from "@/features/matches/constants/quarter";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { EventCategory } from "@/shared/constants/eventCategories";
import { EventType } from "@/shared/constants/eventTypes";
import { Role } from "@/shared/constants/roles";
import { take } from "@/testing/take";

import { AWAY, event, EVENTS, HOME, playsOf } from "./matchEventsFixtures";
import {
  countCategories,
  countRows,
  FILTERABLE_CATEGORIES,
  filterPlays,
  type MatchEventsFilter,
} from "./playFilters";

const NO_FILTER: MatchEventsFilter = {
  quarter: Quarter.ALL,
  categories: new Set(FILTERABLE_CATEGORIES),
  playerIds: new Set(),
  latestFirst: false,
};

describe("filterPlays", () => {
  const plays = playsOf(EVENTS);
  const ids = (filter: Partial<MatchEventsFilter>) =>
    filterPlays(plays, { ...NO_FILTER, ...filter }).map((p) => p.lead.id);

  it("keeps everything without a filter", () => {
    expect(ids({})).toEqual([1, 2, 3, 4, 5]);
  });

  it("narrows to a quarter, a category and players", () => {
    expect(ids({ quarter: "2" })).toEqual([3, 4]);
    expect(ids({ categories: new Set([EventCategory.MADE]) })).toEqual([
      1, 2, 5,
    ]);
    expect(ids({ playerIds: new Set([10, 11]) })).toEqual([1, 3, 5]);
    expect(
      ids({
        quarter: "1",
        categories: new Set([EventCategory.MADE]),
        playerIds: new Set([20]),
      }),
    ).toEqual([2]);
  });

  it("shows several categories at once, and none when none is chosen", () => {
    expect(
      ids({
        categories: new Set([EventCategory.MISS, EventCategory.DEFENSIVE]),
      }),
    ).toEqual([3, 4]);
    expect(ids({ categories: new Set() })).toEqual([]);
  });

  it("always shows an event outside the filterable categories", () => {
    const withTipOff = playsOf([
      event(0, EventType.TIP_OFF, Role.WINNER, 20, AWAY, 1),
      ...EVENTS,
    ]);
    const shown = filterPlays(withTipOff, {
      ...NO_FILTER,
      categories: new Set([EventCategory.MISS]),
    });
    expect(shown.map((p) => p.lead.id)).toEqual([0, 3]);
  });

  it("puts the latest first when asked, keeping the match's score", () => {
    const latest = filterPlays(plays, { ...NO_FILTER, latestFirst: true });
    expect(latest.map((p) => p.lead.id)).toEqual([5, 4, 3, 2, 1]);
    expect(latest[0]?.homeScore).toBe(4);
  });

  it("narrows to every overtime period at once, and nothing of Q4", () => {
    const withOvertime = playsOf([
      ...EVENTS,
      event(55, EventType.MADE_LAYUP, Role.SHOOTER, 20, AWAY, 4),
      event(6, EventType.MADE_LAYUP, Role.SHOOTER, 10, HOME, 5),
      event(7, EventType.MADE_LAYUP, Role.SHOOTER, 20, AWAY, 6),
    ]);
    const shown = filterPlays(withOvertime, {
      ...NO_FILTER,
      quarter: Quarter.OT,
    });
    expect(shown.map((p) => p.lead.id)).toEqual([6, 7]);
  });

  describe("a play with several players and several events", () => {
    // A shooting foul by the away side's 5 on the home side's 6, who makes
    // the first free throw and misses the second: one play, three events.
    const tripToTheLine = playsOf([
      eventOf({
        id: 1,
        type: EventType.TWO_POINT_EXT_SHOOTING_FOUL,
        at: 100,
        players: [
          { role: Role.SHOOTER, id: 6, teamId: HOME },
          { role: Role.FOULER, id: 5, teamId: AWAY },
        ],
      }),
      eventOf({
        id: 2,
        type: EventType.FREE_THROW_MADE,
        at: 100.001,
        players: [{ role: Role.SHOOTER, id: 6, teamId: HOME }],
      }),
      eventOf({
        id: 3,
        type: EventType.FREE_THROW_MISSED,
        at: 100.002,
        players: [{ role: Role.SHOOTER, id: 6, teamId: HOME }],
      }),
    ]);
    const shown = (filter: Partial<MatchEventsFilter>) =>
      filterPlays(tripToTheLine, { ...NO_FILTER, ...filter }).map(
        (p) => p.lead.id,
      );

    it("shows for any one of its players", () => {
      expect(shown({ playerIds: new Set([5]) })).toEqual([1]);
      expect(shown({ playerIds: new Set([6]) })).toEqual([1]);
      expect(shown({ playerIds: new Set([7]) })).toEqual([]);
    });

    it("shows under the category of any one of its events", () => {
      expect(shown({ categories: new Set([EventCategory.MADE]) })).toEqual([1]);
      expect(shown({ categories: new Set([EventCategory.FOUL]) })).toEqual([1]);
      expect(shown({ categories: new Set([EventCategory.TURNOVER]) })).toEqual(
        [],
      );
    });
  });

  describe("rebounds, which sit in their miss's row", () => {
    // Home 6 misses and away 7 rebounds; 7 misses and home 5 rebounds; then
    // 7 scores.
    const plays = playsOf([
      event(1, EventType.MISSED_LAYUP, Role.SHOOTER, 6, HOME, 1),
      event(2, EventType.DEFENSIVE_REBOUND, Role.REBOUNDER, 7, AWAY, 1),
      event(3, EventType.MISSED_FADEAWAY, Role.SHOOTER, 7, AWAY, 1),
      event(4, EventType.DEFENSIVE_REBOUND, Role.REBOUNDER, 5, HOME, 1),
      event(5, EventType.MADE_DUNK, Role.SHOOTER, 7, AWAY, 1),
    ]);
    const shown = (filter: Partial<MatchEventsFilter>) =>
      filterPlays(plays, { ...NO_FILTER, ...filter }).map((p) => p.lead.id);

    it("shows only a player's rebounds when Rebounds is the one category chosen", () => {
      expect(
        shown({
          categories: new Set([EventCategory.REBOUND]),
          playerIds: new Set([7]),
        }),
      ).toEqual([1]);
    });

    it("shows every row a player is in when no category is singled out", () => {
      expect(shown({ playerIds: new Set([7]) })).toEqual([1, 3, 5]);
    });
  });

  it("leaves out the end of each period", () => {
    const withQuarterEnd = playsOf([
      take(EVENTS, 3)[0],
      event(90, EventType.QUARTER_END, Role.SHOOTER, 0, 0, 1),
      take(EVENTS, 3)[2],
    ]);
    expect(
      filterPlays(withQuarterEnd, NO_FILTER).map((p) => p.lead.id),
    ).toEqual([1, 3]);
  });

  it("does not reorder the list it was given", () => {
    filterPlays(plays, { ...NO_FILTER, latestFirst: true });
    expect(plays.map((p) => p.lead.id)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("countCategories", () => {
  it("counts the match's events per filterable category", () => {
    const counts = countCategories([
      ...EVENTS,
      event(6, EventType.INBOUND, Role.SHOOTER, 20, AWAY, 3),
      event(7, EventType.TIP_OFF, Role.WINNER, 20, AWAY, 1),
    ]);
    expect(Object.fromEntries(counts)).toEqual({
      [EventCategory.MADE]: 3,
      [EventCategory.MISS]: 1,
      [EventCategory.FOUL]: 0,
      [EventCategory.TURNOVER]: 0,
      [EventCategory.DEFENSIVE]: 1,
      [EventCategory.REBOUND]: 0,
      [EventCategory.SUBSTITUTION]: 0,
      [EventCategory.INBOUND]: 1,
    });
  });
});

describe("countRows", () => {
  it("counts every play but the ends of periods", () => {
    expect(
      countRows(
        playsOf([
          ...EVENTS,
          event(90, EventType.QUARTER_END, Role.SHOOTER, 0, 0, 3),
        ]),
      ),
    ).toBe(5);
  });
});
