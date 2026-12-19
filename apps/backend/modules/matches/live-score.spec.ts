// apps/backend/modules/matches/live-score.spec.ts
import { foldLiveScores } from "./live-score";

describe("foldLiveScores", () => {
  it("adds each match's periods up into its score, keeping the periods in order", () => {
    const scores = foldLiveScores([
      { matchId: 7, period: 1, home: 18, away: 15 },
      { matchId: 7, period: 2, home: 4, away: 9 },
      { matchId: 8, period: 1, home: 2, away: 0 },
    ]);

    expect(scores.get(7)).toEqual({
      home: 22,
      away: 24,
      periods: [
        { period: 1, home: 18, away: 15 },
        { period: 2, home: 4, away: 9 },
      ],
    });
    expect(scores.get(8)).toEqual({
      home: 2,
      away: 0,
      periods: [{ period: 1, home: 2, away: 0 }],
    });
  });

  it("has no entry for a match with no row", () => {
    expect(foldLiveScores([]).has(7)).toBe(false);
  });
});
