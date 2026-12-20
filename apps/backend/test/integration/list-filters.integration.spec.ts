// apps/backend/test/integration/list-filters.integration.spec.ts
import { Category, CompetitionLevel, Gender } from "@common/constants";
import { ChampionshipsService } from "@modules/competitions/championships/championships.service";
import { MatchesService } from "@modules/matches/matches.service";
import { ClubsService } from "@modules/organizations/clubs/clubs.service";
import { CommitteesService } from "@modules/organizations/committees/committees.service";
import { PlayersService } from "@modules/players/players.service";
import { TeamsService } from "@modules/teams/teams.service";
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

/** The filters every competition-scoped list shares. */
interface ScopeFilters {
  level?: CompetitionLevel;
  division?: number;
  category?: Category;
  gender?: Gender;
  committeeId?: number;
  leagueId?: number;
}

/**
 * Each list filter alone, through real Prisma. A baseline pool and four
 * variants that each differ from it on one championship field, plus a pool
 * whose clubs belong to another league: a filter that is ignored, or reads the
 * wrong column, returns more than the one pool it names, or another one.
 */
/** The fixture pools: a baseline, a variant per field, another league's. */
type PoolName =
  | "baseline"
  | "departmental"
  | "division2"
  | "u15"
  | "female"
  | "otherLeague";

describe("list filters, one at a time", () => {
  let client: Client;
  let prisma: PrismaService;
  const pools = {} as Record<PoolName, PoolFixture>;
  const players = {} as Record<PoolName, number[]>;
  const matches = {} as Record<PoolName | "awayInOtherLeague", number>;

  const ids = (result: { items: { id: number }[] }) =>
    result.items.map((item) => item.id).sort((a, b) => a - b);

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();

    pools.baseline = await createPool(client, { letter: "A" });
    pools.departmental = await createPool(client, {
      letter: "B",
      level: "departmental",
    });
    pools.division2 = await createPool(client, { letter: "C", division: 2 });
    pools.u15 = await createPool(client, { letter: "D", category: "U15" });
    pools.female = await createPool(client, { letter: "E", gender: "female" });

    // A committee with two clubs, in another league than the baseline's.
    const { committee_id: elsewhere } = only(
      await client.query<{ committee_id: number }>(
        `SELECT c.committee_id FROM clubs c JOIN committees m ON m.id = c.committee_id
        WHERE m.league_id <> $1
        GROUP BY c.committee_id HAVING count(*) >= 2
        ORDER BY c.committee_id LIMIT 1`,
        [pools.baseline.leagueId],
      ),
    );
    pools.otherLeague = await createPool(client, {
      letter: "F",
      committeeId: elsewhere,
    });

    // A regional pool mixes committees, so a committee's away games have only
    // the away team in it: this one hosts the other league's team.
    const [baselineHome] = take(pools.baseline.teamIds, 1);
    const [otherLeagueAway] = take(pools.otherLeague.teamIds, 1);
    matches.awayInOtherLeague = await insertScheduledMatch(
      client,
      baselineHome,
      otherLeagueAway,
      "2099-01-02T12:00:00Z",
    );

    for (const [name, pool] of Object.entries(pools) as [
      PoolName,
      PoolFixture,
    ][]) {
      const [home, away] = take(pool.teamIds, 2);
      matches[name] = await insertScheduledMatch(client, home, away);
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
         SELECT 'Filterfix ' || $1, $2, 'SF', 190, 85, '2008-01-01', team_id
           FROM unnest($3::int[]) AS team_id
         RETURNING id`,
        [name, name === "baseline" ? 23 : 4, pool.teamIds],
      );
      players[name] = rows.map((row) => row.id).sort((a, b) => a - b);
    }
  });

  afterAll(async () => {
    const all = Object.values(pools);
    const teams = all.flatMap((pool) => pool.teamIds);
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      teams,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      all.map((pool) => pool.championshipId),
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  /** Each filter, and the one fixture pool it must keep. */
  const CASES: [string, () => ScopeFilters, PoolName][] = [
    ["level", () => ({ level: CompetitionLevel.DEPARTMENTAL }), "departmental"],
    ["division", () => ({ division: 2 }), "division2"],
    ["category", () => ({ category: Category.U15 }), "u15"],
    ["gender", () => ({ gender: Gender.FEMALE }), "female"],
    [
      "committeeId",
      () => ({ committeeId: pools.otherLeague.committeeId }),
      "otherLeague",
    ],
    [
      "leagueId",
      () => ({ leagueId: pools.otherLeague.leagueId }),
      "otherLeague",
    ],
  ];

  // The fixture rows are the only players, teams, matches and championships
  // in the test database, so each list must hold exactly one pool's.
  it.each(CASES)("filters teams by %s", async (_, filters, pool) => {
    const result = await new TeamsService(
      prisma,
      new MatchesService(prisma),
    ).findTeams({
      ...filters(),
      limit: 100,
    });

    expect(ids(result)).toEqual(pools[pool].teamIds);
  });

  it.each(CASES)("filters players by %s", async (_, filters, pool) => {
    const result = await new PlayersService(prisma).findPlayers({
      ...filters(),
      limit: 100,
    });

    expect(ids(result)).toEqual(players[pool]);
  });

  it.each(CASES.slice(0, 4))(
    "filters matches by %s",
    async (_, filters, pool) => {
      const result = await new MatchesService(prisma).findMatches({
        ...filters(),
        limit: 100,
      });

      expect(ids(result)).toEqual([matches[pool]]);
    },
  );

  it.each(CASES.slice(4))(
    "filters matches by %s, home or away",
    async (_, filters) => {
      const result = await new MatchesService(prisma).findMatches({
        ...filters(),
        limit: 100,
      });

      expect(ids(result)).toEqual(
        [matches.otherLeague, matches.awayInOtherLeague].sort((a, b) => a - b),
      );
    },
  );

  it.each(CASES.slice(0, 4))(
    "filters championships by %s",
    async (_, filters, pool) => {
      const result = await new ChampionshipsService(prisma).findChampionships({
        ...filters(),
        limit: 100,
      });

      expect(ids(result)).toEqual([pools[pool].championshipId]);
    },
  );

  it("filters players by jersey number", async () => {
    const result = await new PlayersService(prisma).findPlayers({ number: 23 });

    expect(ids(result)).toEqual(players.baseline);
  });

  it("filters clubs by level, committee and league", async () => {
    const service = new ClubsService(prisma, new MatchesService(prisma));
    const { committeeId, leagueId } = pools.otherLeague;
    // The seeded clubs of that committee and of that league, counted in SQL.
    const counts = only(
      await client.query<{ committee: number; league: number }>(
        `SELECT count(*) FILTER (WHERE c.committee_id = $1)::int AS committee,
              count(*) FILTER (WHERE m.league_id = $2)::int AS league
         FROM clubs c JOIN committees m ON m.id = c.committee_id`,
        [committeeId, leagueId],
      ),
    );

    const byLevel = await service.findClubsByFilters({
      level: CompetitionLevel.DEPARTMENTAL,
    });
    const byCommittee = await service.findClubsByFilters({
      committeeId,
      limit: 100,
    });
    const byLeague = await service.findClubsByFilters({ leagueId, limit: 1 });

    expect(ids(byLevel)).toEqual(pools.departmental.clubIds);
    expect(byCommittee.total).toBe(counts.committee);
    expect(ids(byCommittee)).toEqual(
      expect.arrayContaining(pools.otherLeague.clubIds),
    );
    expect(byLeague.total).toBe(counts.league);
  });

  it("filters committees by league", async () => {
    const { leagueId } = pools.otherLeague;
    const { count } = only(
      await client.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM committees WHERE league_id = $1",
        [leagueId],
      ),
    );

    const committees = await new CommitteesService(prisma).findCommittees({
      leagueId,
    });

    expect(committees).toHaveLength(count);
    expect(committees.map((committee) => committee.id)).toContain(
      pools.otherLeague.committeeId,
    );
  });
});
