// apps/backend/test/integration/shot-charts.integration.spec.ts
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

/**
 * The team and player shot charts through real Prisma. A shot event names its
 * shooter as `player_id` and, for an assisted basket or a block, a second
 * player as `other_player_id`: only the shooter's chart, and the shooter's
 * team's, may show it.
 */
describe("shot charts", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: MatchesService;
  let pool: PoolFixture;
  let home: number;
  let away: number;
  const players = {} as Record<
    "shooter" | "passer" | "opponent" | "blocker",
    number
  >;

  const insertPlayer = async (teamId: number, number: number) => {
    const { id } = only(
      await client.query<{ id: number }>(
        `INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
       VALUES ($1, $2, 'SF', 190, 85, '2008-01-01', $3) RETURNING id`,
        [`Fixture ${number}`, number, teamId],
      ),
    );
    return id;
  };

  const insertEvent = async (
    matchId: number,
    eventType: string,
    second: number,
    playerId: number,
    otherPlayerId: number | null,
    shot: [number, number] | null,
  ) => {
    await client.query(
      `INSERT INTO match_events
         (match_id, event_type, occurred_at, inserted_at, period, clock_seconds,
          player_id, other_player_id, shot_x, shot_y)
       SELECT $1, $2, at, at, 1, 600 - $3::int, $4, $5, $6, $7
       FROM (SELECT '2099-01-01T12:00:00Z'::timestamptz + make_interval(secs => $3::int) AS at) AS moment`,
      [
        matchId,
        eventType,
        second,
        playerId,
        otherPlayerId,
        shot?.[0],
        shot?.[1],
      ],
    );
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new MatchesService(prisma);

    pool = await createPool(client, { letter: "S" });
    [home, away] = take(pool.teamIds, 2);
    players.shooter = await insertPlayer(home, 4);
    players.passer = await insertPlayer(home, 5);
    players.opponent = await insertPlayer(away, 6);
    players.blocker = await insertPlayer(away, 7);

    const atHome = await insertScheduledMatch(client, home, away);
    const awayGame = await insertScheduledMatch(
      client,
      away,
      home,
      "2099-01-08T12:00:00Z",
    );

    // In time order: an assisted basket, a block, a steal (no location), the
    // other side's miss, then a miss in the game the team plays away.
    await insertEvent(
      atHome,
      "made_layup",
      10,
      players.shooter,
      players.passer,
      [1.5, 1],
    );
    await insertEvent(
      atHome,
      "blocked_shot",
      20,
      players.shooter,
      players.blocker,
      [4, 3.25],
    );
    await insertEvent(
      atHome,
      "steal",
      30,
      players.blocker,
      players.shooter,
      null,
    );
    await insertEvent(
      atHome,
      "missed_layup",
      40,
      players.opponent,
      null,
      [2, 1],
    );
    await insertEvent(
      awayGame,
      "missed_catch_and_shoot_three",
      50,
      players.shooter,
      null,
      [7, 2.5],
    );
  });

  afterAll(async () => {
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      pool.teamIds,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [pool.teamIds]);
    await client.query("DELETE FROM championships WHERE id = $1", [
      pool.championshipId,
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  const SHOOTER_SHOTS = [
    { x: 1.5, y: 1, made: true },
    { x: 4, y: 3.25, made: false },
    { x: 7, y: 2.5, made: false },
  ];

  it("gives a team its own players' shots, home and away games, in time order", async () => {
    await expect(service.findShotsByTeamId(home)).resolves.toEqual(
      SHOOTER_SHOTS,
    );
  });

  it("leaves the opponents' shots and blocks off a team's chart", async () => {
    await expect(service.findShotsByTeamId(away)).resolves.toEqual([
      { x: 2, y: 1, made: false },
    ]);
  });

  it("gives a player the shots they took, blocked ones as misses", async () => {
    await expect(service.findShotsByPlayerId(players.shooter)).resolves.toEqual(
      SHOOTER_SHOTS,
    );
  });

  it("puts neither an assisted basket nor a blocked shot on the passer's or the blocker's chart", async () => {
    await expect(service.findShotsByPlayerId(players.passer)).resolves.toEqual(
      [],
    );
    await expect(service.findShotsByPlayerId(players.blocker)).resolves.toEqual(
      [],
    );
  });
});
