// apps/frontend/shared/utils/pageNumbers.spec.ts
import { describe, expect, it } from "vitest";

import { pageNumbers } from "./pageNumbers";

describe("pageNumbers", () => {
  it("lists every page when there are at most five", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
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

  it("lists six pages with a gap once one is skipped", () => {
    expect(pageNumbers(1, 6)).toEqual([1, 2, "gap", 6]);
    expect(pageNumbers(3, 6)).toEqual([1, 2, 3, 4, "gap", 6]);
    expect(pageNumbers(4, 6)).toEqual([1, "gap", 3, 4, 5, 6]);
  });

  it("puts a gap where a single page is skipped", () => {
    expect(pageNumbers(4, 12)).toEqual([1, "gap", 3, 4, 5, "gap", 12]);
    expect(pageNumbers(9, 12)).toEqual([1, "gap", 8, 9, 10, "gap", 12]);
  });
});
