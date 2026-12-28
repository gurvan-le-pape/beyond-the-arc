// That each read the pages depend on finds its rows by an index, as the API's role. The tables
// are empty, where reading them whole costs least: PostgreSQL is told to avoid it, so a plan
// shows the index that can be used, not that it would be chosen on a full table.
import type { Client } from "pg";
import { openDisposable } from "./disposable";

const reads: [what: string, read: string, index: string][] = [
  [
    "the clubs of a committee",
    "clubs WHERE committee_id = 1",
    "clubs_committee_id_idx",
  ],
  [
    "the pools of a championship",
    "pools WHERE championship_id = 1",
    "pools_one_per_letter",
  ],
  ["the teams of a pool", "teams WHERE pool_id = 1", "teams_pool_key"],
  [
    "the teams of a club",
    "teams WHERE club_id = 1 AND season = 2027",
    "teams_one_per_number",
  ],
  ["the matches of a pool", "matches WHERE pool_id = 1", "matches_pool_id_idx"],
  [
    "a team's matches at home",
    "matches WHERE home_team_id = 1",
    "matches_one_per_direction",
  ],
  [
    "a team's matches away",
    "matches WHERE away_team_id = 1",
    "matches_away_team_id_idx",
  ],
  [
    "the matches of a day",
    "matches WHERE starts_at >= '2027-09-18' AND starts_at < '2027-09-19'",
    "matches_starts_at_idx",
  ],
  [
    "the matches being played",
    "matches WHERE status = 'live'",
    "matches_unfinished_idx",
  ],
  [
    "the next matches",
    "matches WHERE status = 'scheduled' AND starts_at >= '2027-09-18' ORDER BY starts_at",
    "matches_unfinished_idx",
  ],
  [
    "the players of a team",
    "registrations WHERE team_id = 1",
    "registrations_one_per_shirt",
  ],
  [
    "a club's players without a team",
    "registrations WHERE club_id = 1 AND team_id IS NULL",
    "registrations_without_team_idx",
  ],
  [
    "the seasons of a player",
    "registrations WHERE player_id = 1",
    "registrations_pkey",
  ],
  [
    "players by letters inside their name",
    "players WHERE search_text LIKE '%efev%'",
    "players_search_text_idx",
  ],
  [
    "the statistics of a match",
    "player_match_statistics WHERE match_id = 1",
    "player_match_statistics_pkey",
  ],
  [
    "the statistics of a player",
    "player_match_statistics WHERE player_id = 1",
    "player_match_statistics_player_id_idx",
  ],
];

describe("the indexes", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let api: Client;
  beforeAll(async () => {
    database = await openDisposable("indexes");
    api = await database.connectAs("bta_api");
    await api.query("SET enable_seqscan = off");
  }, 60_000);
  afterAll(async () => {
    await api.end();
    await database.close();
  });

  it.each(reads)("find %s", async (_, read, index) => {
    const { rows } = await api.query<{ "QUERY PLAN": string }>(
      `EXPLAIN SELECT 1 FROM ${read}`,
    );
    const plan = rows.map((row) => row["QUERY PLAN"]).join("\n");
    const condition = new RegExp(`\\b${index}\\b[^]*?Index Cond: (.*)`).exec(
      plan,
    );
    // It answers the whole condition, in the order asked.
    expect(plan).not.toMatch(/Filter:|Sort/);
    // By its first column: PostgreSQL can also skip through an index for a later one, slowly.
    const { rows: first } = await api.query<{ name: string }>(
      "SELECT pg_get_indexdef($1::regclass, 1, true) AS name",
      [index],
    );
    expect(condition?.[1]).toMatch(
      new RegExp(`\\b${String(first[0]?.name)}\\b`),
    );
  });

  it("leave out of the partial ones the rows no page looks for there", async () => {
    const { rows } = await database.client.query<{ name: string }>(
      `SELECT indexrelid::regclass::text AS name FROM pg_index
       WHERE indpred IS NOT NULL ORDER BY name`,
    );
    expect(rows.map(({ name }) => name)).toEqual([
      "matches_unfinished_idx",
      "registrations_without_team_idx",
    ]);
  });

  it("are each there for a read above, the keys apart", async () => {
    const { rows } = await database.client.query<{ name: string }>(
      `SELECT indexrelid::regclass::text AS name FROM pg_index
       JOIN pg_class ON pg_class.oid = indrelid
       WHERE relnamespace = 'public'::regnamespace
         AND NOT EXISTS (SELECT FROM pg_constraint WHERE conindid = indexrelid)`,
    );
    const known = new Set(reads.map(([, , index]) => index));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter(({ name }) => !known.has(name))).toEqual([]);
  });
});
