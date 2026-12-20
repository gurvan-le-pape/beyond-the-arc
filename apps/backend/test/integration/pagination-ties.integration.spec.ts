// apps/backend/test/integration/pagination-ties.integration.spec.ts
import { Category, Gender } from "@common/constants";
import { ChampionshipsService } from "@modules/competitions/championships/championships.service";
import { MatchesService } from "@modules/matches/matches.service";
import { ClubsService } from "@modules/organizations/clubs/clubs.service";
import { PlayersService } from "@modules/players/players.service";
import { TeamsService } from "@modules/teams/teams.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import { connect, createPool, type PoolFixture, take } from "./harness";

/** One page of a paginated list, as the services return it. */
interface Page {
  items: { id: number }[];
  total: number;
}

/** How many tied rows each list gets: more than one page. */
const TIED = 5;

/** The page size every walk asks for. */
const PAGE = 2;

/**
 * Every paginated list, walked page by page over rows that tie on its sort
 * key. LIMIT and OFFSET give a stable answer only for a total order, so each
 * list breaks ties by id: page 2 must neither repeat nor skip a row of page 1,
 * and no page may hold more rows than were asked for.
 *
 * PostgreSQL returns tied rows in whatever order it reads them. Inserted in id
 * order, a scan of the table or of any index would happen to give id order,
 * and a query with no tiebreak would pass. So each fixture reserves its ids
 * first and inserts the rows highest id first: whatever plan reads them, only
 * the query's own tiebreak gives them back in id order.
 */
describe("pagination over tied sort keys", () => {
  let client: Client;
  let prisma: PrismaService;
  let pool: PoolFixture;
  let clubIds: number[];
  let championshipIds: number[] = [];

  /** `count` fresh ids from a table's sequence, ascending. */
  const reserveIds = async (table: string, count: number) => {
    const { rows } = await client.query<{ id: number }>(
      `SELECT nextval(pg_get_serial_sequence($1, 'id'))::int AS id
         FROM generate_series(1, $2)`,
      [table, count],
    );
    return rows.map((row) => row.id).sort((a, b) => a - b);
  };

  /** The ids of every page of a list, in order. */
  const walk = async (fetch: (page: number) => Promise<Page>) => {
    const ids: number[] = [];
    let total = Infinity;
    for (let page = 1; ids.length < total; page++) {
      const result = await fetch(page);
      expect(result.items.length).toBeLessThanOrEqual(PAGE);
      if (result.items.length === 0) break;
      total = result.total;
      ids.push(...result.items.map((item) => item.id));
    }
    return { ids, total };
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();

    pool = await createPool(client, { letter: "T" });

    clubIds = await reserveIds("clubs", TIED);
    await client.query(
      `INSERT INTO clubs (id, name, committee_id)
       SELECT id, 'Pagefix Twin Club', $2
         FROM unnest($1::int[]) AS id ORDER BY id DESC`,
      [clubIds, pool.committeeId],
    );
  });

  afterAll(async () => {
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      pool.teamIds,
    ]);
    await client.query(
      "DELETE FROM teams WHERE pool_id = $1 OR club_id = ANY($2)",
      [pool.poolId, clubIds],
    );
    await client.query("DELETE FROM clubs WHERE id = ANY($1)", [clubIds]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      [pool.championshipId, ...championshipIds],
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  it("pages clubs that share a name by id", async () => {
    const walked = await walk((page) =>
      new ClubsService(prisma, new MatchesService(prisma)).findClubsByFilters({
        search: "Pagefix Twin",
        page,
        limit: PAGE,
      }),
    );

    expect(walked).toEqual({ ids: clubIds, total: TIED });
  });

  it("pages a club's teams, which share the club's name, by id", async () => {
    const ids = await reserveIds("teams", TIED);
    await client.query(
      `INSERT INTO teams (id, pool_id, club_id, number)
       SELECT id, $2, $3, id FROM unnest($1::int[]) AS id ORDER BY id DESC`,
      [ids, pool.poolId, clubIds[0]],
    );

    const walked = await walk((page) =>
      new TeamsService(prisma, new MatchesService(prisma)).findTeams({
        clubId: clubIds[0],
        page,
        limit: PAGE,
      }),
    );

    expect(walked).toEqual({ ids, total: TIED });
  });

  it("pages players who share a name by id", async () => {
    const ids = await reserveIds("players", TIED);
    await client.query(
      `INSERT INTO players (id, name, number, position, height_cm, weight_kg, birthdate, team_id)
       SELECT id, 'Pagefix Same', n, 'SF', 190, 85, '2008-01-01', $2
         FROM unnest($1::int[]) WITH ORDINALITY AS t(id, n) ORDER BY id DESC`,
      [ids, pool.teamIds[0]],
    );

    const walked = await walk((page) =>
      new PlayersService(prisma).findPlayers({
        search: "Pagefix",
        page,
        limit: PAGE,
      }),
    );

    expect(walked).toEqual({ ids, total: TIED });
  });

  it("pages matches that tip off together by id", async () => {
    const ids = await reserveIds("matches", TIED);
    const [home, away] = take(pool.teamIds, 2);
    await client.query(
      `INSERT INTO matches (id, matchday, starts_at, home_team_id, away_team_id)
       SELECT id, 1, '2099-05-01T18:00:00Z', $2, $3
         FROM unnest($1::int[]) AS id ORDER BY id DESC`,
      [ids, home, away],
    );

    const walked = await walk((page) =>
      new MatchesService(prisma).findMatches({
        poolId: pool.poolId,
        page,
        limit: PAGE,
      }),
    );

    expect(walked).toEqual({ ids, total: TIED });
  });

  it("pages championships of one division and category by id", async () => {
    championshipIds = await reserveIds("championships", TIED);
    await client.query(
      `INSERT INTO championships (id, category, season_year, level, division, gender)
       SELECT id, 'U13', '2099-2100', 'regional', 1, 'female'
         FROM unnest($1::int[]) AS id ORDER BY id DESC`,
      [championshipIds],
    );

    const walked = await walk((page) =>
      new ChampionshipsService(prisma).findChampionships({
        category: Category.U13,
        gender: Gender.FEMALE,
        page,
        limit: PAGE,
      }),
    );

    expect(walked).toEqual({ ids: championshipIds, total: TIED });
  });
});
