// src/frontend/shared/utils/pageNumbers.spec.ts
import { describe, expect, it } from "vitest";

import { pageNumbers } from "./pageNumbers";

describe("pageNumbers", () => {
  it("lists every page when there are at most five", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("puts a gap on both sides of a page in the middle", () => {
    expect(pageNumbers(6, 12)).toEqual([1, "gap", 5, 6, 7, "gap", 12]);
  });

  it("has no gap where no page is skipped", () => {
    expect(pageNumbers(1, 12)).toEqual([1, 2, "gap", 12]);
    expect(pageNumbers(3, 12)).toEqual([1, 2, 3, 4, "gap", 12]);
    expect(pageNumbers(12, 12)).toEqual([1, "gap", 11, 12]);
    expect(pageNumbers(10, 12)).toEqual([1, "gap", 9, 10, 11, 12]);
  });

  it("matches the old sentinel rule on every page of a long list", () => {
    // The rule the control used before, with -1/-2 for the two gaps.
    const old = (current: number, total: number) => {
      const pages: (number | "gap")[] = [1];
      const start = Math.max(2, current - 1);
      const end = Math.min(total - 1, current + 1);
      if (start > 2) pages.push("gap");
      for (let i = start; i <= end; i++) pages.push(i);
      if (end < total - 1) pages.push("gap");
      pages.push(total);
      return pages;
    };
    for (let total = 6; total <= 30; total++)
      for (let current = 1; current <= total; current++)
        expect(pageNumbers(current, total)).toEqual(old(current, total));
  });
});
