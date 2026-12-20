// apps/backend/test/integration/harness.ts
import { Client } from "pg";

const TEST_DATABASE_SUFFIX = "_test";

/**
 * The connection string for the test database. These suites write and delete
 * rows, so a database whose name does not end in `_test` is refused: a stray
 * DATABASE_URL must not reach the dev or production data.
 *
 * @returns the connection string
 * @throws Error if DATABASE_URL is unset or names any other database
 */
function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");

  const database = new URL(url).pathname.slice(1);
  if (!database.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(
      `Refusing to run against "${database}": the database name must end in "${TEST_DATABASE_SUFFIX}".`,
    );
  }
  return url;
}

/** @returns a connected client on the test database */
export async function connect(): Promise<Client> {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  return client;
}

/** A tuple of `N` items of `T`. */
type Tuple<T, N extends number, R extends T[] = []> = R["length"] extends N
  ? R
  : Tuple<T, N, [...R, T]>;

/**
 * The first `count` items of a fixture's list, typed as present.
 *
 * @param list - ids a fixture created, such as a pool's teams
 * @param count - how many the test needs
 * @returns the first `count` items
 * @throws Error if the list is shorter, so a fixture that created too little
 *   fails the setup instead of passing undefined ids along
 */
export function take<T, N extends number>(
  list: readonly T[],
  count: N,
): Tuple<T, N> {
  if (list.length < count) {
    throw new Error(`Expected at least ${count} items, got ${list.length}.`);
  }
  return list.slice(0, count) as Tuple<T, N>;
}

/**
 * The row of a query that returns exactly one, such as an INSERT … RETURNING
 * of one row or an aggregate.
 *
 * @param result - the query's result
 * @returns its only row
 * @throws Error if the query returned no row or several
 */
export function only<T>(result: { rows: T[] }): T {
  const [row] = take(result.rows, 1);
  if (result.rows.length > 1) {
    throw new Error(`Expected one row, got ${result.rows.length}.`);
  }
  return row;
}

/** Ids of a championship's pool and the teams assigned to it. */
export interface PoolFixture {
  championshipId: number;
  poolId: number;
  teamIds: number[];
  clubIds: number[];
  leagueId: number;
  committeeId: number;
}

/** What a fixture pool's championship and teams are. */
export interface PoolOptions {
  level?: "national" | "regional" | "departmental";
  category?: string;
  gender?: "male" | "female";
  division?: number;
  letter?: string;
  teamCount?: number;
  /** Where the teams' clubs come from; the committee with the most clubs by default. */
  committeeId?: number;
}

let nextTeamNumber = 1;

/**
 * Creates a championship and a pool, with teams from the seeded clubs created
 * in it, as the scheduler creates them.
 *
 * @param client - the connection to write on
 * @param options - the championship and pool to create
 * @returns the ids of what was created
 */
export async function createPool(
  client: Client,
  options: PoolOptions = {},
): Promise<PoolFixture> {
  const {
    level = "regional",
    category = "U18",
    gender = "male",
    division = 1,
    letter = "A",
    teamCount = 2,
    committeeId: fromCommittee,
  } = options;

  const { rows: clubs } = await client.query<{
    id: number;
    committee_id: number;
    league_id: number;
  }>(
    `SELECT c.id, c.committee_id, m.league_id
       FROM clubs c JOIN committees m ON m.id = c.committee_id
      WHERE c.committee_id = coalesce($2, (
        SELECT committee_id FROM clubs
         GROUP BY committee_id ORDER BY count(*) DESC, committee_id LIMIT 1
      ))
      ORDER BY c.id LIMIT $1`,
    [teamCount, fromCommittee ?? null],
  );
  const [{ committee_id: committeeId, league_id: leagueId }] = take(clubs, 1);

  const { id: championshipId } = only(
    await client.query<{ id: number }>(
      `INSERT INTO championships
       (category, season_year, level, division, gender)
     VALUES ($1, '2099-2100', $2, $3, $4) RETURNING id`,
      [category, level, division, gender],
    ),
  );
  const { id: poolId } = only(
    await client.query<{ id: number }>(
      `INSERT INTO pools (championship_id, letter)
     VALUES ($1, $2) RETURNING id`,
      [championshipId, letter],
    ),
  );

  // RETURNING carries no order guarantee, so the ids are put back in the
  // clubs' order, which is ascending club id.
  const { rows: teams } = await client.query<{ id: number; club_id: number }>(
    `INSERT INTO teams (pool_id, club_id, number)
     SELECT $1, club_id, number
       FROM unnest($2::int[], $3::int[]) AS t(club_id, number)
     RETURNING id, club_id`,
    [poolId, clubs.map((club) => club.id), clubs.map(() => nextTeamNumber++)],
  );
  teams.sort((a, b) => a.club_id - b.club_id);
  const teamIds = teams.map((team) => team.id);

  return {
    championshipId,
    poolId,
    teamIds,
    clubIds: clubs.map((club) => club.id),
    leagueId,
    committeeId,
  };
}

/**
 * Inserts a scheduled match, as the season generator does.
 *
 * @param client - the connection to write on
 * @param homeTeamId - the home team
 * @param awayTeamId - the away team
 * @param startsAt - tip-off, an ISO 8601 instant
 * @returns the match's id
 */
export async function insertScheduledMatch(
  client: Client,
  homeTeamId: number,
  awayTeamId: number,
  startsAt = "2099-01-01T12:00:00Z",
): Promise<number> {
  const { id } = only(
    await client.query<{ id: number }>(
      `INSERT INTO matches (matchday, starts_at, home_team_id, away_team_id)
     VALUES (1, $1, $2, $3) RETURNING id`,
      [startsAt, homeTeamId, awayTeamId],
    ),
  );
  return id;
}

/**
 * Records a result with the statement the scheduler runs
 * (`apps/scheduler/db/repositories/match_repository.py`).
 *
 * @param client - the connection to write on
 * @param matchId - the match
 * @param homeScore - the home team's score
 * @param awayScore - the away team's score
 * @param forfeit - whether the match was forfeited, by the side scoring 0
 * @param boxScore - the stat lines by player id, as compute_box_score writes them
 */
export async function completeMatch(
  client: Client,
  matchId: number,
  homeScore: number,
  awayScore: number,
  forfeit = false,
  boxScore: Record<string, unknown> = {},
): Promise<void> {
  await client.query(
    `UPDATE matches
        SET home_team_score = $1, away_team_score = $2, overtime = false,
            forfeit = $3, box_score = $4, status = 'completed'
      WHERE id = $5`,
    [homeScore, awayScore, forfeit, JSON.stringify(boxScore), matchId],
  );
}
