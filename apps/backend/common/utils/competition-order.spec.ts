// apps/backend/common/utils/competition-order.spec.ts
import { byProminence } from "./competition-order";

const competition = (
  id: number,
  level: string,
  category: string,
  division = 1,
) => ({ id, level, category, division });

describe("byProminence", () => {
  it("puts national first, seniors first, lower divisions first, then the lower id", () => {
    const sorted = [
      competition(1, "departmental", "Seniors"),
      competition(2, "regional", "U15"),
      competition(3, "regional", "U18", 2),
      competition(4, "regional", "U18", 1),
      competition(5, "national", "U11"),
      competition(7, "regional", "Seniors"),
      competition(6, "regional", "Seniors"),
    ].sort(byProminence);

    expect(sorted.map((c) => c.id)).toEqual([5, 6, 7, 4, 3, 2, 1]);
  });

  it("puts a level or category it does not know after every known one", () => {
    const sorted = [
      competition(1, "unknown", "Seniors"),
      competition(2, "departmental", "Seniors"),
      competition(3, "departmental", "Veterans"),
    ].sort(byProminence);

    expect(sorted.map((c) => c.id)).toEqual([2, 3, 1]);
  });
});
