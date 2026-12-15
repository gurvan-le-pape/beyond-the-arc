// apps/frontend/shared/components/blocks/stat-comparison/resolveValue.spec.ts
import { createFormatter } from "next-intl";
import { describe, expect, it } from "vitest";

import { createStatFormat } from "@/shared/utils/statFormat";

import { getWinner, resolveValue } from "./resolveValue";

const format = createFormatter({ locale: "fr" });
const { perGame, percent } = createStatFormat(format);
const options = {
  formatNumber: (value: number) => format.number(value),
  formatPercent: percent,
  percentageMap: { fieldGoals: "fieldGoalPercentage" },
};

describe("resolveValue", () => {
  it("formats the display without changing the number compared", () => {
    const a = resolveValue({ pointsPerGame: 12.5 }, "pointsPerGame", {
      ...options,
      formatNumber: perGame,
    });
    const b = resolveValue({ pointsPerGame: 9 }, "pointsPerGame", {
      ...options,
      formatNumber: perGame,
    });

    expect(a).toEqual({ display: "12,5", numeric: 12.5 });
    expect(b).toEqual({ display: "9,0", numeric: 9 });
    expect(getWinner(a.numeric, b.numeric)).toBe("A");
  });

  it("pairs a made/attempted stat with its percentage and compares on it", () => {
    expect(
      resolveValue(
        { fieldGoals: "27/54", fieldGoalPercentage: 50 },
        "fieldGoals",
        options,
      ),
    ).toEqual({ display: "27/54 (50\u00a0%)", numeric: 50 });
  });

  it("drops the parenthetical when the percentage is null", () => {
    expect(
      resolveValue(
        { fieldGoals: "0/0", fieldGoalPercentage: null },
        "fieldGoals",
        options,
      ).display,
    ).toBe("0/0");
  });

  it("compares a stat sent as numeric text on its number", () => {
    const a = resolveValue({ rebounds: "8" }, "rebounds", options);
    const b = resolveValue({ rebounds: "11" }, "rebounds", options);

    expect(a).toEqual({ display: "8", numeric: 8 });
    expect(getWinner(a.numeric, b.numeric)).toBe("B");
  });

  it("never lets a made/attempted string without its percentage win", () => {
    const unpaired = resolveValue(
      { freeThrows: "9/10" },
      "freeThrows",
      options,
    );

    expect(unpaired.display).toBe("9/10");
    expect(getWinner(unpaired.numeric, 4)).toBe("tie");
    expect(getWinner(4, unpaired.numeric)).toBe("tie");
  });

  it("shows the missing label for an absent stat and never wins on it", () => {
    const missing = resolveValue({}, "pointsPerGame", {
      ...options,
      missingLabel: "N/D",
    });

    expect(missing.display).toBe("N/D");
    expect(getWinner(missing.numeric, 3)).toBe("tie");
  });

  it("treats a stat sent as null like an absent one, even where lower wins", () => {
    const missing = resolveValue({ turnovers: null }, "turnovers", {
      ...options,
      missingLabel: "N/D",
    });

    expect(missing.display).toBe("N/D");
    expect(getWinner(missing.numeric, 3, true)).toBe("tie");
  });
});

describe("getWinner", () => {
  it("gives the row to the higher side, left or right", () => {
    expect(getWinner(42, 38)).toBe("A");
    expect(getWinner(38, 42)).toBe("B");
  });

  it("gives turnovers and fouls to the lower side", () => {
    expect(getWinner(9, 14, true)).toBe("A");
    expect(getWinner(14, 9, true)).toBe("B");
  });

  it("calls an equal pair a tie, whichever way it counts", () => {
    expect(getWinner(12, 12)).toBe("tie");
    expect(getWinner(12, 12, true)).toBe("tie");
  });
});
