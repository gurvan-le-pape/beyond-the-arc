// apps/backend/common/utils/standings.util.properties.spec.ts
import fc from "fast-check";

import { computeStandings, type StandingMatch } from "./standings.util";

/**
 * Properties every pool's standings must have, on pools and results that
 * fast-check draws. A result is what the scheduler can write: a winner with
 * more points than the loser, or a forfeit at 20–0.
 */

interface Pool {
  teamIds: number[];
  matches: StandingMatch[];
}

const FORFEIT_SCORE = 20;

const result = (teamCount: number) =>
  fc
    .record({
      home: fc.nat({ max: teamCount - 1 }),
      offset: fc.integer({ min: 1, max: teamCount - 1 }),
      loserScore: fc.nat({ max: 140 }),
      margin: fc.integer({ min: 1, max: 60 }),
      homeWins: fc.boolean(),
      forfeit: fc.boolean(),
    })
    .map((drawn) => {
      const loser = drawn.forfeit ? 0 : drawn.loserScore;
      const winner = drawn.forfeit ? FORFEIT_SCORE : loser + drawn.margin;
      return {
        home: drawn.home,
        away: (drawn.home + drawn.offset) % teamCount,
        homeScore: drawn.homeWins ? winner : loser,
        awayScore: drawn.homeWins ? loser : winner,
        forfeit: drawn.forfeit,
      };
    });

const pool: fc.Arbitrary<Pool> = fc
  .uniqueArray(fc.integer({ min: 1, max: 10_000 }), {
    minLength: 2,
    maxLength: 14,
  })
  .chain((teamIds) =>
    fc.array(result(teamIds.length), { maxLength: 60 }).map((results) => ({
      teamIds,
      matches: results.map((drawn) => ({
        // Both indices are drawn below teamIds.length.
        homeTeamId: teamIds[drawn.home]!,
        awayTeamId: teamIds[drawn.away]!,
        homeTeamScore: drawn.homeScore,
        awayTeamScore: drawn.awayScore,
        forfeit: drawn.forfeit,
      })),
    })),
  );

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

describe("computeStandings, on any pool", () => {
  it("hands out 3 points a match, 2 for a forfeit, and loses no score", () => {
    fc.assert(
      fc.property(pool, ({ teamIds, matches }) => {
        const rows = computeStandings(teamIds, matches);
        const forfeits = matches.filter((m) => m.forfeit).length;

        expect(rows).toHaveLength(teamIds.length);
        expect(sum(rows.map((r) => r.points))).toBe(
          3 * matches.length - forfeits,
        );
        expect(sum(rows.map((r) => r.gamesWon))).toBe(matches.length);
        expect(sum(rows.map((r) => r.gamesForfeited))).toBe(forfeits);
        expect(sum(rows.map((r) => r.pointDifference))).toBe(0);
        for (const row of rows) {
          expect(row.gamesPlayed).toBe(
            row.gamesWon + row.gamesLost + row.gamesForfeited,
          );
        }
      }),
    );
  });

  it("does not depend on the order of the teams or the matches", () => {
    fc.assert(
      fc.property(pool, fc.func(fc.integer()), ({ teamIds, matches }, key) => {
        const shuffle = <T>(items: T[]) =>
          items
            .map((item, index) => ({ item, order: key(index) }))
            .sort((a, b) => a.order - b.order)
            .map(({ item }) => item);

        expect(computeStandings(shuffle(teamIds), shuffle(matches))).toEqual(
          computeStandings(teamIds, matches),
        );
      }),
    );
  });

  it("ranks best first, tied teams together, and skips a rank after a tie", () => {
    fc.assert(
      fc.property(pool, ({ teamIds, matches }) => {
        const rows = computeStandings(teamIds, matches);

        rows.forEach((row, index) => {
          const above = index > 0 ? rows[index - 1] : undefined;
          if (!above) {
            expect(row.rank).toBe(1);
            return;
          }
          const tied =
            above.points === row.points &&
            above.pointDifference === row.pointDifference;
          expect(row.rank).toBe(tied ? above.rank : index + 1);
          expect(
            above.points > row.points ||
              (above.points === row.points &&
                above.pointDifference >= row.pointDifference),
          ).toBe(true);
        });
      }),
    );
  });
});
