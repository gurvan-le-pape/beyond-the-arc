// apps/backend/test/integration/name-search.integration.spec.ts
import { MatchesService } from "@modules/matches/matches.service";
import { ClubsService } from "@modules/organizations/clubs/clubs.service";
import { PlayersService } from "@modules/players/players.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import { connect, createPool, only, type PoolFixture } from "./harness";

/**
 * Name search through real Prisma and PostgreSQL. `contains` becomes ILIKE,
 * where `%` and `_` are wildcards and `\` escapes; a search for any of them
 * must match the character itself, or `?search=%` lists every row.
 */
describe("name search", () => {
  let client: Client;
  let prisma: PrismaService;
  let pool: PoolFixture;

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    pool = await createPool(client, { letter: "N" });

    // Each pair differs only where a wildcard would blur them.
    await client.query(
      `INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
       SELECT name, number, 'SF', 190, 85, '2008-01-01', $1
         FROM unnest($2::text[]) WITH ORDINALITY AS t(name, number)`,
      [
        pool.teamIds[0],
        [
          "Searchfix 100% Ana",
          "Searchfix 1000 Bo",
          "Searchfix A_S Cy",
          "Searchfix ABS Dee",
          "Searchfix C\\D Eli",
          "Searchfix CD Fay",
        ],
      ],
    );
  });

  afterAll(async () => {
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [pool.teamIds]);
    await client.query("DELETE FROM championships WHERE id = $1", [
      pool.championshipId,
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  const playerNames = async (search: string) =>
    (await new PlayersService(prisma).findPlayers({ search })).items
      .map((player) => player.name)
      .sort();

  it.each([
    ["%", ["Searchfix 100% Ana"]],
    ["0%", ["Searchfix 100% Ana"]],
    ["A_S", ["Searchfix A_S Cy"]],
    ["C\\D", ["Searchfix C\\D Eli"]],
  ])("matches %s in a player's name literally", async (search, expected) => {
    expect(await playerNames(search)).toEqual(expected);
  });

  it("still matches any part of a name, regardless of case", async () => {
    expect(await playerNames("searchFIX a")).toEqual([
      "Searchfix ABS Dee",
      "Searchfix A_S Cy",
    ]);
  });

  it("matches a wildcard literally in club names too", async () => {
    const clubs = new ClubsService(prisma, new MatchesService(prisma));
    // The seeded clubs, counted without LIKE.
    const { percent, underscore } = only(
      await client.query<{ percent: number; underscore: number }>(
        `SELECT count(*) FILTER (WHERE strpos(name, '%') > 0)::int AS percent,
              count(*) FILTER (WHERE strpos(name, '_') > 0)::int AS underscore
         FROM clubs`,
      ),
    );

    const percentResult = await clubs.findClubsByFilters({ search: "%" });
    const underscoreResult = await clubs.findClubsByFilters({ search: "_" });

    expect(percentResult.total).toBe(percent);
    expect(percentResult.items.every((club) => club.name.includes("%"))).toBe(
      true,
    );
    expect(underscoreResult.total).toBe(underscore);
  });
});
