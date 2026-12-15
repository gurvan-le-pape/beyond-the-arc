// apps/backend/test/integration/match-reads.integration.spec.ts
import { MatchesService } from "@modules/matches/matches.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import {
  connect,
  createPool,
  insertScheduledMatch,
  type PoolFixture,
} from "./harness";

const TIP_OFF = "2099-01-01T12:00:00Z";

/**
 * A match's play-by-play and a pool's match list through real Prisma. Events
 * that share a second (a foul, its free throws, the substitutions after it)
 * keep the order the scheduler inserted them in; a pool lists its own games,
 * by tip-off.
 */
describe("match reads", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: MatchesService;
  let pool: PoolFixture;
  let otherPool: PoolFixture;
  const players: Record<string, number> = {};

  const insertPlayer = async (teamId: number, number: number) => {
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO players (name, number, position, height_cm, weight_kg, birthdate, team_id)
       VALUES ($1, $2, 'SF', 190, 85, '2008-01-01', $3) RETURNING id`,
      [`Fixture ${number}`, number, teamId],
    );
    return rows[0].id;
  };

  /** Inserts an event `second` seconds after tip-off; returns its id. */
  const insertEvent = async (
    matchId: number,
    eventType: string,
    second: number,
    playerId: number,
    otherPlayerId: number | null = null,
  ) => {
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO match_events
         (match_id, event_type, occurred_at, player_id, other_player_id)
       VALUES ($1, $2, $3::timestamptz + make_interval(secs => $4), $5, $6)
       RETURNING id`,
      [matchId, eventType, TIP_OFF, second, playerId, otherPlayerId],
    );
    return rows[0].id;
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new MatchesService(prisma);

    pool = await createPool(client, { letter: "P", teamCount: 3 });
    otherPool = await createPool(client, { letter: "Q", category: "U15" });
    const [teamA, teamB] = pool.teamIds;
    players.shooter = await insertPlayer(teamA, 4);
    players.fouler = await insertPlayer(teamB, 5);
    players.sub = await insertPlayer(teamB, 6);
  });

  afterAll(async () => {
    const teams = [...pool.teamIds, ...otherPool.teamIds];
    await client.query("DELETE FROM matches WHERE home_team_id = ANY($1)", [
      teams,
    ]);
    await client.query("DELETE FROM teams WHERE id = ANY($1)", [teams]);
    await client.query("DELETE FROM championships WHERE id = ANY($1)", [
      [pool.championshipId, otherPool.championshipId],
    ]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  it("plays a match back in time order, and in insertion order within a second", async () => {
    const [teamA, teamB] = pool.teamIds;
    const matchId = await insertScheduledMatch(client, teamA, teamB, TIP_OFF);

    // Inserted out of time order: the foul's second first, as the scheduler
    // writes it (foul, free throws, then the substitution), then two earlier
    // plays.
    const foul = await insertEvent(
      matchId,
      "2_point_int_shooting_foul",
      30,
      players.shooter,
      players.fouler,
    );
    const firstFreeThrow = await insertEvent(
      matchId,
      "free_throw_made",
      30,
      players.shooter,
    );
    const secondFreeThrow = await insertEvent(
      matchId,
      "free_throw_missed",
      30,
      players.shooter,
    );
    const substitution = await insertEvent(
      matchId,
      "substitution",
      30,
      players.fouler,
      players.sub,
    );
    const tipOff = await insertEvent(matchId, "tip_off", 0, players.shooter);
    const steal = await insertEvent(
      matchId,
      "steal",
      12,
      players.fouler,
      players.shooter,
    );

    // An update writes a row anew at the end of the table, as any later
    // write or vacuum can on a table that lives for a season: storage order
    // stops matching insertion order, so only the query's own order holds.
    await client.query(
      "UPDATE match_events SET event_type = event_type WHERE id = $1",
      [foul],
    );

    const { matchEvents } = await service.findMatchById(matchId);

    expect(matchEvents.map((event) => event.id)).toEqual([
      tipOff,
      steal,
      foul,
      firstFreeThrow,
      secondFreeThrow,
      substitution,
    ]);
    expect(matchEvents[2]).toMatchObject({
      period: 1,
      secondsLeft: 570,
      players: [
        { role: "shooter", player: { id: players.shooter } },
        { role: "fouler", player: { id: players.fouler } },
      ],
    });
  });

  it("lists a pool's matches by tip-off, ties by id, and none from another pool", async () => {
    const [teamA, teamB, teamC] = pool.teamIds;
    const [otherHome, otherAway] = otherPool.teamIds;
    const lastWeek = await insertScheduledMatch(
      client,
      teamA,
      teamB,
      "2099-02-08T12:00:00Z",
    );
    const firstOfTwo = await insertScheduledMatch(
      client,
      teamC,
      teamA,
      "2099-02-01T12:00:00Z",
    );
    const secondOfTwo = await insertScheduledMatch(
      client,
      teamB,
      teamC,
      "2099-02-01T12:00:00Z",
    );
    await insertScheduledMatch(
      client,
      otherHome,
      otherAway,
      "2099-02-01T12:00:00Z",
    );

    const matches = await service.findMatchesByPoolId(pool.poolId);

    // The play-by-play test's match tipped off in January.
    expect(matches.map((match) => match.id).slice(1)).toEqual([
      firstOfTwo,
      secondOfTwo,
      lastWeek,
    ]);
    expect(matches[1]).toMatchObject({
      homeTeam: { id: teamC },
      awayTeam: { id: teamA },
    });
  });
});
