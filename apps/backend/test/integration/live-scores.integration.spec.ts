// apps/backend/test/integration/live-scores.integration.spec.ts
import { PoolsService } from "@modules/competitions/pools/pools.service";
import { MatchesService } from "@modules/matches/matches.service";
import { ClubsService } from "@modules/organizations/clubs/clubs.service";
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

const TIP_OFF = "2099-01-01T12:00:00Z";

/**
 * A live match's score through real Prisma and PostgreSQL: added up from its
 * events on read (ADR 0008), the same in each response that holds it, while
 * the stored scores stay null until the whistle.
 */
describe("live scores", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: MatchesService;
  let pool: PoolFixture;
  let live: number;
  let justTippedOff: number;
  let scheduled: number;
  const players = {} as Record<"home" | "away", number>;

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

  /** Inserts an event with its clock, as the live engine writes one. */
  const insertEvent = async (
    matchId: number,
    eventType: string,
    period: number,
    playerId: number | null,
  ) => {
    await client.query(
      `INSERT INTO match_events
         (match_id, event_type, occurred_at, inserted_at, player_id, period, clock_seconds)
       VALUES ($1, $2, $3, $3, $4, $5, 300)`,
      [matchId, eventType, TIP_OFF, playerId, period],
    );
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new MatchesService(prisma);

    // The fifth team plays nothing live.
    pool = await createPool(client, { letter: "L", teamCount: 5 });
    const [home, away, third, fourth] = take(pool.teamIds, 4);
    players.home = await insertPlayer(home, 4);
    players.away = await insertPlayer(away, 5);

    live = await insertScheduledMatch(client, home, away, TIP_OFF);
    justTippedOff = await insertScheduledMatch(client, third, fourth, TIP_OFF);
    scheduled = await insertScheduledMatch(client, home, third, TIP_OFF);
    await client.query(
      "UPDATE matches SET status = 'live' WHERE id = ANY($1)",
      [[live, justTippedOff]],
    );

    // Q1 ends 3–3: a three, then a layup and a free throw; a missed free
    // throw and a steal score nothing. Q2, still being played: a dunk.
    await insertEvent(live, "made_catch_and_shoot_three", 1, players.home);
    await insertEvent(live, "made_layup", 1, players.away);
    await insertEvent(live, "free_throw_made", 1, players.away);
    await insertEvent(live, "free_throw_missed", 1, players.home);
    await insertEvent(live, "steal", 1, players.home);
    await insertEvent(live, "quarter_end", 1, null);
    await insertEvent(live, "made_dunk", 2, players.home);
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

  const LIVE_SCORE = {
    homeTeamScore: 5,
    awayTeamScore: 3,
    periodScores: [
      { period: 1, home: 3, away: 3 },
      { period: 2, home: 2, away: 0 },
    ],
  };

  it("adds a live match's score up from its events, in each response that holds it", async () => {
    const byPool = await service.findMatchesByPoolId(pool.poolId);
    const page = await service.findMatches({ poolId: pool.poolId });
    const detail = await service.findMatchById(live);

    expect(byPool.find((m) => m.id === live)).toMatchObject(LIVE_SCORE);
    expect(page.items.find((m) => m.id === live)).toMatchObject(LIVE_SCORE);
    expect(detail).toMatchObject(LIVE_SCORE);
  });

  it("stands a live match with no event yet at 0–0, and leaves a scheduled one unscored", async () => {
    const byPool = await service.findMatchesByPoolId(pool.poolId);

    expect(byPool.find((m) => m.id === justTippedOff)).toMatchObject({
      homeTeamScore: 0,
      awayTeamScore: 0,
      periodScores: [],
    });
    expect(byPool.find((m) => m.id === scheduled)).toMatchObject({
      homeTeamScore: null,
      awayTeamScore: null,
      periodScores: [],
    });
  });

  it("gives the same score in each side's team history, and leaves a scheduled one unscored", async () => {
    const teams = new TeamsService(prisma, service);
    const [home, away] = take(pool.teamIds, 2);

    const homeHistory = await teams.findTeamMatchHistory(home);
    const awayHistory = await teams.findTeamMatchHistory(away);

    expect(homeHistory.find((m) => m.id === live)).toMatchObject({
      homeTeamScore: 5,
      awayTeamScore: 3,
    });
    expect(awayHistory.find((m) => m.id === live)).toMatchObject({
      homeTeamScore: 5,
      awayTeamScore: 3,
    });
    expect(homeHistory.find((m) => m.id === scheduled)).toMatchObject({
      homeTeamScore: null,
      awayTeamScore: null,
    });
  });

  it("stores nothing: the match row keeps its null score until the whistle", async () => {
    const { rows } = await client.query<{ home_team_score: number | null }>(
      "SELECT home_team_score FROM matches WHERE id = $1",
      [live],
    );
    expect(rows[0]?.home_team_score).toBeNull();
  });

  it("lists the clubs playing now, home and away, each once and ascending", async () => {
    const clubIds = await service.findLiveClubIds();

    expect(clubIds).toEqual(expect.arrayContaining(pool.clubIds.slice(0, 4)));
    expect(clubIds).not.toContain(pool.clubIds[4]);
    expect(clubIds).toEqual([...new Set(clubIds)].sort((a, b) => a - b));
  });

  it("ranks the pool as it stands: the 5–3 match counted, the 0–0 one not, every playing team marked", async () => {
    const pools = new PoolsService(prisma, service);
    const [home, away, third, fourth, fifth] = take(pool.teamIds, 5);

    const rows = await pools.findLiveStandings(pool.poolId);
    const byTeam = new Map(rows.map((row) => [row.teamId, row]));

    expect(byTeam.get(home)).toMatchObject({
      rank: 1,
      points: 2,
      gamesWon: 1,
      pointsFor: 5,
      pointsAgainst: 3,
      officialRank: 1,
      isPlaying: true,
    });
    expect(byTeam.get(away)).toMatchObject({
      rank: 2,
      points: 1,
      gamesLost: 1,
      isPlaying: true,
    });
    for (const team of [third, fourth]) {
      expect(byTeam.get(team)).toMatchObject({
        gamesPlayed: 0,
        isPlaying: true,
      });
    }
    expect(byTeam.get(fifth)).toMatchObject({
      gamesPlayed: 0,
      isPlaying: false,
    });
    // The official table has no result yet: every team shares first place.
    expect(rows.every((row) => row.officialRank === 1)).toBe(true);
    expect(
      (await pools.findStandings(pool.poolId)).every(
        (row) => row.gamesPlayed === 0,
      ),
    ).toBe(true);
  });

  it("ranks a club's teams as they stand, the same as the pool table", async () => {
    const [home, , , , fifth] = take(pool.teamIds, 5);
    const clubs = new ClubsService(prisma, service);
    const teamClub = async (teamId: number) =>
      (await prisma.client.teams.findUniqueOrThrow({ where: { id: teamId } }))
        .clubId;

    const leading = await clubs.findTeamStandings(await teamClub(home));
    const idle = await clubs.findTeamStandings(await teamClub(fifth));

    expect(leading.find((row) => row.teamId === home)).toMatchObject({
      poolId: pool.poolId,
      poolSize: 5,
      rank: 1,
      officialRank: 1,
      points: 2,
      gamesPlayed: 1,
      isPlaying: true,
    });
    expect(idle.find((row) => row.teamId === fifth)).toMatchObject({
      rank: 3,
      officialRank: 1,
      gamesPlayed: 0,
      isPlaying: false,
    });
    expect(await clubs.findTeamStandings(2_000_000_000)).toEqual([]);
  });
});
