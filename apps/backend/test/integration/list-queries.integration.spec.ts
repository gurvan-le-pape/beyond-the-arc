// apps/backend/test/integration/list-queries.integration.spec.ts
import { Category, CompetitionLevel, Gender } from "@common/constants";
import { ChampionshipsService } from "@modules/competitions/championships/championships.service";
import { PoolsService } from "@modules/competitions/pools/pools.service";
import { MatchesService } from "@modules/matches/matches.service";
import { ClubsService } from "@modules/organizations/clubs/clubs.service";
import { PlayersService } from "@modules/players/players.service";
import { TeamsService } from "@modules/teams/teams.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import {
  completeMatch,
  connect,
  createPool,
  insertScheduledMatch,
  only,
  type PoolFixture,
  take,
} from "./harness";

/**
 * Runs the list queries through real Prisma, so they exercise the generated
 * where clauses and selects against the schema rather than mocks of them.
 */
describe("list queries", () => {
  let client: Client;
  let prisma: PrismaService;
  let regional: PoolFixture;
  let departmental: PoolFixture;
  let clubName: string;
  const matches = {} as Record<
    "departmental" | "earlyOn29" | "lateOn29" | "on30",
    number
  >;
  const fixturePools: PoolFixture[] = [];

  const ids = (result: { items: { id: number }[] }) =>
    result.items.map((item) => item.id).sort((a, b) => a - b);

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();

    regional = await createPool(client, {
      level: "regional",
      category: "U18",
      gender: "male",
      division: 1,
      letter: "A",
      teamCount: 3,
    });
    departmental = await createPool(client, {
      level: "departmental",
      category: "U15",
      gender: "female",
      division: 2,
      letter: "B",
    });
    fixturePools.push(regional, departmental);

    const [first, second, third] = take(regional.teamIds, 3);
    // 23:30 UTC on 28 March 2026 is already 29 March in Paris, where the
    // clocks change that night: 22:00 UTC on the 29th is midnight on the 30th.
    matches.earlyOn29 = await insertScheduledMatch(
      client,
      first,
      second,
      "2026-03-28T23:30:00Z",
    );
    matches.lateOn29 = await insertScheduledMatch(
      client,
      second,
      third,
      "2026-03-29T21:59:00Z",
    );
    matches.on30 = await insertScheduledMatch(
      client,
      third,
      first,
      "2026-03-29T22:00:00Z",
    );
    const [departmentalHome, departmentalAway] = take(departmental.teamIds, 2);
    matches.departmental = await insertScheduledMatch(
      client,
      departmentalHome,
      departmentalAway,
      "2026-04-01T12:00:00Z",
    );
    // Every fixture match is matchday 1; this one is the second round.
    await client.query("UPDATE matches SET matchday = 2 WHERE id = $1", [
      matches.on30,
    ]);

    await completeMatch(client, matches.earlyOn29, 80, 70);
    await completeMatch(client, matches.lateOn29, 60, 75);

    ({ name: clubName } = only(
      await client.query<{ name: string }>(
        "SELECT name FROM clubs WHERE id = $1",
        [regional.clubIds[2]],
      ),
    ));

    await client.query(
      `INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
       VALUES ('Zéphyrine Fixture', 7, 'PG', 180, 70, '2008-01-01', $1),
              ('Other Person', 8, 'C', 200, 95, '2008-01-01', $2)`,
      [first, departmental.teamIds[0]],
    );
  });

  afterAll(async () => {
    const teams = fixturePools.flatMap((pool) => pool.teamIds);
    const championships = fixturePools.map((pool) => pool.championshipId);
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      teams,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      championships,
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  describe("MatchesService.findMatches", () => {
    const service = () => new MatchesService(prisma);

    it("returns the relations the match cards read", async () => {
      const { items } = await service().findMatches({
        poolId: regional.poolId,
      });

      for (const match of items) {
        expect(match.pool.championship.level).toBe(CompetitionLevel.REGIONAL);
        expect(match.homeTeam.club.name).toEqual(expect.any(String));
        expect(match.awayTeam.club.name).toEqual(expect.any(String));
      }
    });

    it("reads a date as a day in Paris, across the clock change", async () => {
      const on29 = await service().findMatches({ date: "2026-03-29" });
      const on28 = await service().findMatches({ date: "2026-03-28" });
      const on30 = await service().findMatches({ date: "2026-03-30" });

      expect(ids(on29)).toEqual([matches.earlyOn29, matches.lateOn29]);
      expect(ids(on28)).toEqual([]);
      expect(ids(on30)).toEqual([matches.on30]);
    });

    it("filters through the pool's championship", async () => {
      const result = await service().findMatches({
        level: CompetitionLevel.DEPARTMENTAL,
        gender: Gender.FEMALE,
        category: Category.U15,
        division: 2,
      });

      expect(ids(result)).toEqual([matches.departmental]);
    });

    it("lets a pool id take over from the championship filters", async () => {
      const result = await service().findMatches({
        poolId: departmental.poolId,
        level: CompetitionLevel.REGIONAL,
      });

      expect(ids(result)).toEqual([matches.departmental]);
    });

    it("keeps one matchday of a pool", async () => {
      const first = await service().findMatches({
        poolId: regional.poolId,
        matchday: 1,
      });
      const second = await service().findMatches({
        poolId: regional.poolId,
        matchday: 2,
      });

      expect(ids(first)).toEqual([matches.earlyOn29, matches.lateOn29]);
      expect(ids(second)).toEqual([matches.on30]);
    });

    it("combines a club name search with an organization filter", async () => {
      const search = clubName.toLowerCase();

      const inLeague = await service().findMatches({
        search,
        leagueId: regional.leagueId,
        poolId: regional.poolId,
      });
      const elsewhere = await service().findMatches({
        search,
        committeeId: 999999,
      });

      expect(ids(inLeague)).toEqual([matches.lateOn29, matches.on30]);
      expect(ids(elsewhere)).toEqual([]);
    });
  });

  describe("TeamsService.findTeams", () => {
    const service = () => new TeamsService(prisma, new MatchesService(prisma));

    it("filters on the team's own columns and its pool's", async () => {
      const byCategory = await service().findTeams({
        category: Category.U15,
        gender: Gender.FEMALE,
      });
      const byPool = await service().findTeams({ poolId: regional.poolId });
      const byLevel = await service().findTeams({
        level: CompetitionLevel.DEPARTMENTAL,
        division: 2,
      });

      expect(ids(byCategory)).toEqual(departmental.teamIds);
      expect(ids(byPool)).toEqual(regional.teamIds);
      expect(ids(byLevel)).toEqual(departmental.teamIds);
    });

    it("keeps a club's team and a team number within a pool", async () => {
      const { number } = only(
        await client.query<{ number: number }>(
          "SELECT number FROM teams WHERE id = $1",
          [regional.teamIds[1]],
        ),
      );

      const byClub = await service().findTeams({
        poolId: regional.poolId,
        clubId: regional.clubIds[1],
      });
      const byNumber = await service().findTeams({
        poolId: regional.poolId,
        number,
      });

      expect(ids(byClub)).toEqual([regional.teamIds[1]]);
      expect(ids(byNumber)).toEqual([regional.teamIds[1]]);
    });

    it("returns the relations the team cards read", async () => {
      const { items } = await service().findTeams({
        poolId: regional.poolId,
      });

      for (const team of items) {
        expect(team.club.name).toEqual(expect.any(String));
        expect(team.club.committee).toBeDefined();
        expect(team.pool?.championship.level).toBe(CompetitionLevel.REGIONAL);
      }
    });
  });

  describe("PlayersService.findPlayers", () => {
    const service = () => new PlayersService(prisma);

    it("searches names regardless of case", async () => {
      const { items } = await service().findPlayers({ search: "ZÉPHYRINE" });

      expect(items.map((player) => player.name)).toEqual(["Zéphyrine Fixture"]);
    });

    it("keeps the players of a club and of a team number", async () => {
      const { number } = only(
        await client.query<{ number: number }>(
          "SELECT number FROM teams WHERE id = $1",
          [regional.teamIds[0]],
        ),
      );
      // The fixture clubs are real seeded clubs, so the search narrows the
      // result to the two fixture players.
      const names = async (query: object) =>
        (
          await service().findPlayers({ search: "fixture", ...query })
        ).items.map((player) => player.name);

      expect(await names({ clubId: regional.clubIds[0] })).toEqual([
        "Zéphyrine Fixture",
      ]);
      expect(await names({ clubId: regional.clubIds[1] })).toEqual([]);
      expect(await names({ teamNumber: number })).toEqual([
        "Zéphyrine Fixture",
      ]);
      expect(await names({ teamNumber: number + 100_000 })).toEqual([]);
    });

    it("filters through the team and its pool", async () => {
      const { items } = await service().findPlayers({
        level: CompetitionLevel.DEPARTMENTAL,
      });

      expect(items.map((player) => player.name)).toEqual(["Other Person"]);
      expect(items[0]?.team.club.name).toEqual(expect.any(String));
    });
  });

  describe("ClubsService.findClubsByFilters", () => {
    it("keeps the clubs with a matching team", async () => {
      const service = new ClubsService(prisma, new MatchesService(prisma));

      const { items } = await service.findClubsByFilters({
        level: CompetitionLevel.DEPARTMENTAL,
      });

      expect(ids({ items })).toEqual(departmental.clubIds);
    });

    it("lists clubs in alphabetical order", async () => {
      // Inserted from Z to A, so their ids run against the names.
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO clubs (name, committee_id)
         SELECT name, $2 FROM unnest($1::text[]) AS name RETURNING id`,
        [
          ["Orderfix Zola", "Orderfix Mira", "Orderfix Abel"],
          regional.committeeId,
        ],
      );
      try {
        const { items } = await new ClubsService(
          prisma,
          new MatchesService(prisma),
        ).findClubsByFilters({
          search: "Orderfix",
        });

        expect(items.map((club) => club.name)).toEqual([
          "Orderfix Abel",
          "Orderfix Mira",
          "Orderfix Zola",
        ]);
      } finally {
        await client.query("DELETE FROM clubs WHERE id = ANY($1)", [
          rows.map((row) => row.id),
        ]);
      }
    });
  });

  describe("ChampionshipsService.findChampionships", () => {
    // Both fixtures draw their teams from the same clubs, so the regional pool
    // has teams from the committee that organises the departmental one.
    const found = async (filters: {
      committeeId?: number;
      leagueId?: number;
    }) => {
      const service = new ChampionshipsService(prisma);
      const { items } = await service.findChampionships({
        ...filters,
        limit: 100,
      });
      return items.map((item) => item.id);
    };

    it("keeps a committee's filter to the championships it organises", async () => {
      const ids = await found({ committeeId: departmental.committeeId });

      expect(ids).toContain(departmental.championshipId);
      expect(ids).not.toContain(regional.championshipId);
    });

    it("finds a league's regional and departmental championships", async () => {
      const ids = await found({ leagueId: regional.leagueId });

      expect(ids).toEqual(
        expect.arrayContaining([
          regional.championshipId,
          departmental.championshipId,
        ]),
      );
    });

    it("leaves national championships out of a league's and a committee's lists", async () => {
      // A national pool drawing the same league's and committee's clubs.
      const national = await createPool(client, {
        level: "national",
        category: "Seniors",
        letter: "N",
      });
      fixturePools.push(national);
      expect(national.leagueId).toBe(regional.leagueId);

      const byLeague = await found({ leagueId: regional.leagueId });
      const byCommittee = await found({ committeeId: national.committeeId });

      expect(byLeague).toContain(regional.championshipId);
      expect(byLeague).not.toContain(national.championshipId);
      expect(byCommittee).not.toContain(national.championshipId);
    });

    it("lists a championship's pools by letter", async () => {
      // Added after pool A, C before B, so their ids do not follow the letters.
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO pools (championship_id, letter)
         SELECT $1, letter FROM unnest($2::text[]) AS letter RETURNING id`,
        [regional.championshipId, ["C", "B"]],
      );
      try {
        const championship = await new ChampionshipsService(
          prisma,
        ).findChampionshipById(regional.championshipId);

        expect(championship.pools.map((pool) => pool.letter)).toEqual([
          "A",
          "B",
          "C",
        ]);
      } finally {
        await client.query("DELETE FROM pools WHERE id = ANY($1)", [
          rows.map((row) => row.id),
        ]);
      }
    });

    it("reads the organiser off the championship's teams", async () => {
      const service = new ChampionshipsService(prisma);

      await expect(
        service.findChampionshipById(departmental.championshipId),
      ).resolves.toMatchObject({
        committeeId: departmental.committeeId,
        leagueId: departmental.leagueId,
      });
      await expect(
        service.findChampionshipById(regional.championshipId),
      ).resolves.toMatchObject({
        committeeId: null,
        leagueId: regional.leagueId,
      });
    });

    it("gives each pool the matchdays of a double round robin of its teams", async () => {
      const service = new ChampionshipsService(prisma);

      const { items } = await service.findChampionships({
        leagueId: regional.leagueId,
        limit: 100,
      });
      const pools = items.flatMap((item) => item.pools);

      // Three teams play six matchdays, each sitting one out per half; two play two.
      expect(pools).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: regional.poolId, nbMatchdays: 6 }),
          expect.objectContaining({ id: departmental.poolId, nbMatchdays: 2 }),
        ]),
      );
    });
  });

  describe("PoolsService.findStandings", () => {
    it("ranks the pool's teams from its matches, with each team's form", async () => {
      const service = new PoolsService(prisma, new MatchesService(prisma));
      const [first, second, third] = take(regional.teamIds, 3);

      const entries = await service.findStandings(regional.poolId);

      expect(
        entries.map(({ teamId, rank, points }) => ({ teamId, rank, points })),
      ).toEqual([
        { teamId: third, rank: 1, points: 2 },
        { teamId: first, rank: 2, points: 2 },
        { teamId: second, rank: 3, points: 2 },
      ]);
      const firstEntry = entries.find((entry) => entry.teamId === first);
      expect(firstEntry?.form.map((game) => game.result)).toEqual(["W"]);
    });

    it("counts only completed matches, and a forfeit as the loser's", async () => {
      const service = new PoolsService(prisma, new MatchesService(prisma));
      const standings = await createPool(client, {
        level: "regional",
        category: "U13",
        gender: "female",
        division: 3,
        letter: "C",
        teamCount: 3,
      });
      fixturePools.push(standings);
      const [first, second, third] = take(standings.teamIds, 3);
      const insert = (home: number, away: number) =>
        insertScheduledMatch(client, home, away);

      await insert(first, second);
      for (const status of ["generating", "failed"]) {
        const match = await insert(first, third);
        await client.query("UPDATE matches SET status = $1 WHERE id = $2", [
          status,
          match,
        ]);
      }
      await completeMatch(client, await insert(second, first), 0, 20, true);

      const entries = await service.findStandings(standings.poolId);

      expect(
        entries.map(({ teamId, gamesPlayed, gamesForfeited, points }) => ({
          teamId,
          gamesPlayed,
          gamesForfeited,
          points,
        })),
      ).toEqual([
        { teamId: first, gamesPlayed: 1, gamesForfeited: 0, points: 2 },
        { teamId: third, gamesPlayed: 0, gamesForfeited: 0, points: 0 },
        { teamId: second, gamesPlayed: 1, gamesForfeited: 1, points: 0 },
      ]);
    });
  });
});
