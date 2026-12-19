// apps/frontend/features/matches/components/detail/live-matchup/liveStatus.spec.ts
import { describe, expect, it } from "vitest";

import type { MatchEvent } from "@/features/matches/types/MatchEvent";
import { eventOf } from "@/features/matches/utils/matchEventFixtures";
import { EventType } from "@/shared/constants/eventTypes";

import { liveStatus } from "./liveStatus";

function at(type: string, period: number, secondsLeft: number): MatchEvent {
  return { ...eventOf({ type, period }), secondsLeft };
}

describe("liveStatus", () => {
  it("is tip-off before the first event", () => {
    expect(liveStatus([])).toEqual({ kind: "tipOff" });
  });

  it("reads the period and clock off the latest event, not an earlier one", () => {
    const events = [
      at(EventType.MADE_LAYUP, 2, 300),
      at(EventType.DEFENSIVE_REBOUND, 2, 81),
    ];

    expect(liveStatus(events)).toEqual({
      kind: "running",
      period: 2,
      secondsLeft: 81,
    });
  });

  it("is half-time after the second period's buzzer", () => {
    const events = [
      at(EventType.MADE_LAYUP, 2, 4),
      at(EventType.QUARTER_END, 2, 0),
    ];

    expect(liveStatus(events)).toEqual({
      kind: "break",
      period: 2,
      halfTime: true,
    });
  });

  it.each([1, 3, 4, 5])(
    "is a break, not half-time, after period %i's buzzer",
    (period) => {
      expect(liveStatus([at(EventType.QUARTER_END, period, 0)])).toEqual({
        kind: "break",
        period,
        halfTime: false,
      });
    },
  );

  it("is running again once the next period's first event comes", () => {
    const events = [
      at(EventType.QUARTER_END, 2, 0),
      at(EventType.MADE_LAYUP, 3, 589),
    ];

    expect(liveStatus(events)).toEqual({
      kind: "running",
      period: 3,
      secondsLeft: 589,
    });
  });
});
