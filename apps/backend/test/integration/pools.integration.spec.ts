// apps/backend/test/integration/pools.integration.spec.ts
import { PoolsService } from "@modules/competitions/pools/pools.service";
import { MatchesService } from "@modules/matches/matches.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import {
  completeMatch,
  connect,
  createPool,
  insertScheduledMatch,
  type PoolFixture,
  type PoolOptions,
  take,
} from "./harness";

/** Later than any other suite's fixture, so it is the latest round. */
const ROUND = "2101-03-07T20:00:00Z";
/** A round after every other one here, tipped off and being played. */
const LIVE_ROUND = "2101-03-21T20:00:00Z";

/**
 * The home page's latest round and a pool's standings form, through real
 * Prisma: which pools played the last completed round, in what order and on
 * which matchday, and each team's last five games played, home and away,
 * oldest first.
 */
describe("pools", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: PoolsService;
  const pools: PoolFixture[] = [];

  /** A pool of two teams that played each other at `startsAt`. */
  const poolWithMatch = async (
    options: PoolOptions,
    startsAt: string,
    completed = true,
  ) => {
    const pool = await createPool(client, options);
    pools.push(pool);
    const [home, away] = take(pool.teamIds, 2);
    const matchId = await insertScheduledMatch(client, home, away, startsAt);
    if (completed) await completeMatch(client, matchId, 70, 60);
    return pool;
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new PoolsService(prisma, new MatchesService(prisma));
  });

  afterAll(async () => {
    const teams = pools.flatMap((pool) => pool.teamIds);
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      teams,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      pools.map((pool) => pool.championshipId),
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  it("lists the pools of the latest completed round, regional before departmental, older categories and lower divisions first", async () => {
    // Created out of the expected order, so pool ids do not give it away.
    const departmental = await poolWithMatch(
      { level: "departmental", category: "Seniors", letter: "A" },
      ROUND,
    );
    const regionalU15 = await poolWithMatch(
      { level: "regional", category: "U15", letter: "B" },
      ROUND,
    );
    const regionalU18Second = await poolWithMatch(
      { level: "regional", category: "U18", division: 2, letter: "C" },
      ROUND,
    );
    const regionalU18First = await poolWithMatch(
      { level: "regional", category: "U18", division: 1, letter: "D" },
      ROUND,
    );
    // D played matchday 1 the week before; the round is its matchday 2.
    const [dHome, dAway] = take(regionalU18First.teamIds, 2);
    await client.query(
      "UPDATE matches SET matchday = 2 WHERE home_team_id = $1 AND starts_at = $2",
      [dHome, ROUND],
    );
    const dFirst = await insertScheduledMatch(
      client,
      dAway,
      dHome,
      "2101-02-28T20:00:00Z",
    );
    await completeMatch(client, dFirst, 65, 60);
    // Neither belongs to the round: one played the week before, and the other
    // tips off later but has not been played.
    await poolWithMatch({ letter: "E" }, "2101-02-28T20:00:00Z");
    await poolWithMatch({ letter: "F" }, "2101-03-14T20:00:00Z", false);

    const recent = await service.findRecentPools();

    expect(recent.map((pool) => pool.id)).toEqual([
      regionalU18First.poolId,
      regionalU18Second.poolId,
      regionalU15.poolId,
      departmental.poolId,
    ]);
    expect(recent[0]).toMatchObject({
      letter: "D",
      championshipId: regionalU18First.championshipId,
      matchday: 2,
      playedAt: new Date(ROUND),
    });
  });

  it("features the round being played, not only its forfeits: a live match counts as played", async () => {
    // A later round: one regional match live, one departmental match already
    // completed, as a forfeit is at tip-off. Counting completed matches only,
    // the completed one's pool alone would be the round.
    const live = await poolWithMatch(
      { level: "regional", category: "Seniors", letter: "H" },
      LIVE_ROUND,
      false,
    );
    await client.query(
      "UPDATE matches SET status = 'live' WHERE home_team_id = $1",
      [live.teamIds[0]],
    );
    const forfeited = await poolWithMatch(
      { level: "departmental", category: "Seniors", letter: "I" },
      LIVE_ROUND,
    );

    const recent = await service.findRecentPools();

    expect(recent.map((pool) => pool.id)).toEqual([
      live.poolId,
      forfeited.poolId,
    ]);
    expect(recent[0]).toMatchObject({ playedAt: new Date(LIVE_ROUND) });
  });

  it("gives each of the pool's teams its last five games played, home and away, oldest first, with a forfeit marked", async () => {
    const pool = await createPool(client, { letter: "G", teamCount: 3 });
    pools.push(pool);
    const [a, b, c] = take(pool.teamIds, 3);

    // A's season, inserted out of order so ids do not follow the dates:
    // [date, home, away, home score, away score, forfeit]
    const season: [string, number, number, number, number, boolean][] = [
      ["2099-02-05", c, a, 80, 70, false], // A loses away
      ["2099-01-15", a, c, 0, 20, true], // A forfeits at home
      ["2099-01-01", a, b, 75, 60, false], // A wins at home: the sixth-last
      ["2099-01-22", b, a, 50, 66, false], // A wins away
      ["2099-01-08", c, a, 72, 64, false], // A loses away
      ["2099-01-29", a, b, 81, 79, false], // A wins at home
    ];
    const ids: Record<string, number> = {};
    for (const [date, home, away, homeScore, awayScore, forfeit] of season) {
      const id = await insertScheduledMatch(
        client,
        home,
        away,
        `${date}T18:00:00Z`,
      );
      ids[date] = id;
      await completeMatch(client, id, homeScore, awayScore, forfeit);
    }

    // Not played yet: it counts for nobody.
    await insertScheduledMatch(client, a, b, "2099-03-05T18:00:00Z");

    const standings = await service.findStandings(pool.poolId);
    expect(standings.map((row) => row.teamId).sort()).toEqual([a, b, c].sort());
    const formOf = (teamId: number) =>
      standings.find((row) => row.teamId === teamId)?.form;

    expect(formOf(a)).toEqual([
      { matchId: ids["2099-01-08"], result: "L" },
      { matchId: ids["2099-01-15"], result: "F" },
      { matchId: ids["2099-01-22"], result: "W" },
      { matchId: ids["2099-01-29"], result: "W" },
      { matchId: ids["2099-02-05"], result: "L" },
    ]);
    expect(formOf(c)).toEqual([
      { matchId: ids["2099-01-08"], result: "W" },
      { matchId: ids["2099-01-15"], result: "W" },
      { matchId: ids["2099-02-05"], result: "W" },
    ]);
  });
});
