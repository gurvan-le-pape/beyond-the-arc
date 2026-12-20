// apps/backend/test/integration/match-day.integration.spec.ts
import { CompetitionLevel } from "@common/constants";
import { MatchesService } from "@modules/matches/matches.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import {
  connect,
  createPool,
  insertScheduledMatch,
  only,
  type PoolFixture,
  take,
} from "./harness";

/** A Saturday after every other fixture's dates, and the days around it. */
const DAY = "2102-05-08";
const WEEK_BEFORE = "2102-05-01T18:00:00Z";
// 23:30 in Paris (UTC+2 in May): still DAY there.
const LATE_ON_DAY = "2102-05-08T21:30:00Z";
// 00:30 in Paris: the next competition day, though DAY in UTC.
const PAST_MIDNIGHT = "2102-05-08T22:30:00Z";

/**
 * One competition day's matches, grouped by championship, through real
 * Prisma and PostgreSQL: the championships most prominent first and paged,
 * each pool's matches by letter then tip-off, the day bounded in Paris time,
 * and the days around it.
 */
describe("match day", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: MatchesService;
  const pools: PoolFixture[] = [];
  const extraTeams: number[] = [];
  let departmental: PoolFixture;
  let regionalSeniors: PoolFixture;
  let regionalU18: PoolFixture;
  const ids = {} as Record<
    | "departmental"
    | "nextDay"
    | "poolAEarly"
    | "poolALate"
    | "poolBEarly"
    | "u18"
    | "weekBefore",
    number
  >;

  const pool = async (options: Parameters<typeof createPool>[1]) => {
    const created = await createPool(client, options);
    pools.push(created);
    return created;
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new MatchesService(prisma);

    // Created out of the expected order, so ids do not give it away.
    departmental = await pool({ level: "departmental", category: "Seniors" });
    regionalU18 = await pool({ level: "regional", category: "U18" });
    regionalSeniors = await pool({
      level: "regional",
      category: "Seniors",
      letter: "B",
    });
    // Pool A of the same championship, created after B.
    const { id: poolA } = only(
      await client.query<{ id: number }>(
        "INSERT INTO pools (championship_id, letter) VALUES ($1, 'A') RETURNING id",
        [regionalSeniors.championshipId],
      ),
    );
    const { rows: teamsA } = await client.query<{ id: number }>(
      `INSERT INTO teams (pool_id, club_id, number)
       SELECT $1, club_id, 900 + ord
         FROM unnest($2::int[]) WITH ORDINALITY AS t(club_id, ord)
       RETURNING id`,
      [poolA, regionalSeniors.clubIds],
    );
    extraTeams.push(...teamsA.map((team) => team.id));

    const [dHome, dAway] = take(departmental.teamIds, 2);
    const [uHome, uAway] = take(regionalU18.teamIds, 2);
    const [bHome, bAway] = take(regionalSeniors.teamIds, 2);
    const [aHome, aAway] = take(extraTeams, 2);
    ids.departmental = await insertScheduledMatch(
      client,
      dHome,
      dAway,
      `${DAY}T13:00:00Z`,
    );
    ids.u18 = await insertScheduledMatch(client, uHome, uAway, LATE_ON_DAY);
    ids.poolBEarly = await insertScheduledMatch(
      client,
      bHome,
      bAway,
      `${DAY}T13:00:00Z`,
    );
    ids.poolALate = await insertScheduledMatch(
      client,
      aHome,
      aAway,
      `${DAY}T18:00:00Z`,
    );
    ids.poolAEarly = await insertScheduledMatch(
      client,
      aAway,
      aHome,
      `${DAY}T13:00:00Z`,
    );
    ids.nextDay = await insertScheduledMatch(
      client,
      uAway,
      uHome,
      PAST_MIDNIGHT,
    );
    ids.weekBefore = await insertScheduledMatch(
      client,
      dAway,
      dHome,
      WEEK_BEFORE,
    );
    await client.query("UPDATE matches SET status = 'live' WHERE id = $1", [
      ids.poolAEarly,
    ]);
  });

  afterAll(async () => {
    const teams = [...pools.flatMap((p) => p.teamIds), ...extraTeams];
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      teams,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      pools.map((p) => p.championshipId),
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  it("groups the day's matches by championship, most prominent first, pools by letter then tip-off", async () => {
    const day = await service.findMatchDay({ date: DAY });

    expect(day.items.map((group) => group.championship.id)).toEqual([
      regionalSeniors.championshipId,
      regionalU18.championshipId,
      departmental.championshipId,
    ]);
    expect(day.total).toBe(3);
    expect(day.items[0]?.matches.map((match) => match.id)).toEqual([
      ids.poolAEarly,
      ids.poolALate,
      ids.poolBEarly,
    ]);
    // 23:30 in Paris is the day's; 00:30 the next day is not.
    expect(day.items[1]?.matches.map((match) => match.id)).toEqual([ids.u18]);
  });

  it("gives a live match its score so far", async () => {
    const day = await service.findMatchDay({ date: DAY });

    expect(day.items[0]?.matches[0]).toMatchObject({
      id: ids.poolAEarly,
      status: "live",
      homeTeamScore: 0,
      awayTeamScore: 0,
    });
  });

  it("pages by championship and takes the competition filters", async () => {
    const second = await service.findMatchDay({ date: DAY, page: 2, limit: 2 });
    expect(second.items.map((group) => group.championship.id)).toEqual([
      departmental.championshipId,
    ]);
    expect(second.total).toBe(3);

    const filtered = await service.findMatchDay({
      date: DAY,
      level: CompetitionLevel.DEPARTMENTAL,
    });
    expect(filtered.items.map((group) => group.championship.id)).toEqual([
      departmental.championshipId,
    ]);
  });

  it("is empty on a day without matches", async () => {
    const day = await service.findMatchDay({ date: "2102-05-05" });

    expect(day.items).toEqual([]);
    expect(day.total).toBe(0);
  });

  it("gives the nearest match days on either side, in Paris time", async () => {
    expect(await service.findMatchDays({ date: DAY })).toEqual({
      previous: "2102-05-01",
      next: "2102-05-09",
    });
    expect(await service.findMatchDays({ date: "2102-05-05" })).toEqual({
      previous: "2102-05-01",
      next: DAY,
    });
    expect(await service.findMatchDays({ date: "2102-05-09" })).toMatchObject({
      previous: DAY,
      next: null,
    });
  });
});
