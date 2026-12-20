// apps/backend/test/integration/team-match-history.integration.spec.ts
import { MatchesService } from "@modules/matches/matches.service";
import { TeamsService } from "@modules/teams/teams.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import {
  completeMatch,
  connect,
  createPool,
  insertScheduledMatch,
  type PoolFixture,
  take,
} from "./harness";

/**
 * A team's match history through real Prisma: every game it plays, at home or
 * away, played or still to come, newest first, and none of its pool's other
 * games.
 */
describe("team match history", () => {
  let client: Client;
  let prisma: PrismaService;
  let pool: PoolFixture;

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    pool = await createPool(client, { letter: "H", teamCount: 3 });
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

  it("lists a team's home and away games, played and to come, newest first", async () => {
    const [a, b, c] = take(pool.teamIds, 3);
    // Inserted out of date order, so ids do not follow the dates.
    const awayWin = await insertScheduledMatch(
      client,
      b,
      a,
      "2099-01-22T18:00:00Z",
    );
    const homeWin = await insertScheduledMatch(
      client,
      a,
      b,
      "2099-01-01T18:00:00Z",
    );
    const upcomingAway = await insertScheduledMatch(
      client,
      c,
      a,
      "2099-01-29T18:00:00Z",
    );
    const notTheirs = await insertScheduledMatch(
      client,
      b,
      c,
      "2099-01-08T18:00:00Z",
    );
    await completeMatch(client, homeWin, 75, 60);
    await completeMatch(client, awayWin, 50, 66);
    await completeMatch(client, notTheirs, 70, 71);

    const history = await new TeamsService(
      prisma,
      new MatchesService(prisma),
    ).findTeamMatchHistory(a);

    expect(history.map((match) => match.id)).toEqual([
      upcomingAway,
      awayWin,
      homeWin,
    ]);
    expect(history[0]).toMatchObject({
      status: "scheduled",
      homeTeamScore: null,
      homeTeam: { id: c },
      awayTeam: { id: a },
    });
    expect(history[1]).toMatchObject({
      status: "completed",
      homeTeamScore: 50,
      awayTeamScore: 66,
      homeTeam: { id: b },
      awayTeam: { id: a },
    });
  });
});
