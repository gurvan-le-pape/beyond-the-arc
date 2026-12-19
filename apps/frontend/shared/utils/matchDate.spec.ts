// apps/frontend/shared/utils/matchDate.spec.ts
import { describe, expect, it } from "vitest";

import {
  competitionToday,
  formatMatchDate,
  formatMatchDay,
  formatMatchDayMonth,
  formatMatchDayTime,
  formatMatchTime,
} from "./matchDate";

// 17:00 UTC on Saturday 24 October 2026 is 19:00 in Paris, the day before the
// clocks go back — and 18:00 the day after, when they have.
const BEFORE_DST_END = "2026-10-24T17:00:00Z";
const AFTER_DST_END = "2026-10-26T17:00:00Z";

describe("formatMatchDayTime", () => {
  it("gives the day and the start time in the competition's zone", () => {
    const formatted = formatMatchDayTime(BEFORE_DST_END, "fr");
    expect(formatted).toContain("24");
    expect(formatted).toContain("19:00");
  });

  it("follows the zone's own offset across a clock change", () => {
    expect(formatMatchDayTime(AFTER_DST_END, "fr")).toContain("18:00");
  });
});

describe("formatMatchDayMonth", () => {
  it("gives the day of the month in the competition's zone", () => {
    // 23:30 UTC on the 24th is already the 25th in Paris.
    expect(formatMatchDayMonth("2026-10-24T23:30:00Z", "fr")).toContain("25");
  });
});

describe("formatMatchDay", () => {
  it("leaves the time out", () => {
    expect(formatMatchDay(BEFORE_DST_END, "fr")).not.toContain("19");
  });
});

describe("formatMatchDate", () => {
  // 5 March: day and month differ, so their order shows.
  const FIFTH_OF_MARCH = "2026-03-05T12:00:00Z";

  it("puts the day first in French and the month first in English", () => {
    expect(formatMatchDate(FIFTH_OF_MARCH, "fr")).toBe("05/03/2026");
    expect(formatMatchDate(FIFTH_OF_MARCH, "en")).toBe("03/05/2026");
  });

  it("gives the date in the competition's zone", () => {
    // 23:30 UTC on the 5th is already the 6th in Paris.
    expect(formatMatchDate("2026-03-05T23:30:00Z", "fr")).toBe("06/03/2026");
  });
});

describe("formatMatchTime", () => {
  it("gives the start time in the competition's zone, either side of a clock change", () => {
    expect(formatMatchTime(BEFORE_DST_END, "fr")).toBe("19:00");
    expect(formatMatchTime(AFTER_DST_END, "fr")).toBe("18:00");
  });

  it("uses the locale's clock", () => {
    expect(formatMatchTime(BEFORE_DST_END, "en")).toMatch(/^07:00\sPM$/);
  });
});

describe("competitionToday", () => {
  it("is the day in Paris, not in UTC: late evening UTC is already tomorrow there", () => {
    expect(competitionToday(new Date("2026-12-19T22:59:00Z"))).toBe(
      "2026-12-19",
    );
    expect(competitionToday(new Date("2026-12-19T23:00:00Z"))).toBe(
      "2026-12-20",
    );
    // Summer time: midnight in Paris is 22:00 UTC.
    expect(competitionToday(new Date("2026-06-19T22:00:00Z"))).toBe(
      "2026-06-20",
    );
  });
});
