// What the tables of a finished match refuse, and that a match written by hand reads back equal.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "pg";
import {
  insert,
  openDisposable,
  optionalColumns,
  refusal,
  type Row,
  rulesOf,
  undone,
} from "./disposable";
import { insertLeague, insertPlayers, match } from "./league";

const result = {
  status: "finished",
  home_score: 5,
  away_score: 4,
  home_periods: "{5,0,0,0}",
  away_periods: "{0,4,0,0}",
};

// Six plays: with two players and a place, with one player, of a side alone, of nobody.
const plays = {
  kinds: [
    "made_layup",
    "made_step_back_three",
    "timeout",
    "quarter_end",
    "made_dunk",
    "made_layup",
  ],
  sides: [1, 1, 2, 0, 2, 2],
  player_ids: [1, 2, 0, 0, 3, 4],
  other_player_ids: [2, 0, 0, 0, 4, 0],
  xs_cm: [750, 0, -1, -1, 760, 740],
  ys_cm: [160, 0, -1, -1, 150, 170],
  periods: [1, 1, 1, 1, 2, 2],
  clocks_seconds: [588, 540, 512, 0, 300, 12],
  home_scores: [2, 5, 5, 5, 5, 5],
  away_scores: [0, 0, 0, 0, 2, 4],
};
type Plays = Record<keyof typeof plays, (string | number | null)[]>;
const fields = Object.keys(plays) as (keyof Plays)[];
/** The same plays with one value changed in some of the lists. */
const changed = (change: Partial<Record<keyof Plays, [number, unknown]>>) =>
  Object.fromEntries(
    fields.map((field) => {
      const [place, value] = change[field] ?? [];
      return [
        field,
        plays[field].map((was, index) => (index === place ? value : was)),
      ];
    }),
  ) as Plays;
const written = (lists: Partial<Plays>) => lists as unknown as Row;
const matchPlays: Row = { match_id: 1, ...written(plays) };

const statistics = {
  match_id: 1,
  player_id: 1,
  seconds: 1845,
  twos_made: 1,
  twos_taken: 2,
  threes_made: 3,
  threes_taken: 4,
  free_throws_made: 5,
  free_throws_taken: 6,
  rebounds_offensive: 7,
  rebounds_defensive: 8,
  assists: 9,
  steals: 10,
  blocks: 11,
  turnovers: 12,
  fouls: 4,
  plus_minus: -13,
};

const refusedPlays: [rule: string, change: Row][] = [
  ["match_plays_match_id_fkey", { match_id: 99 }],
  // A NULL in each list, which keeps its length, then each as a list of lists.
  ...fields.map((field): [string, Row] => [
    "match_plays_each_list_whole",
    written(changed({ [field]: [5, null] })),
  ]),
  ...fields.map((field): [string, Row] => [
    "match_plays_each_list_whole",
    { [field]: [plays[field]] } as unknown as Row,
  ]),
  [
    "match_plays_at_least_one",
    written(Object.fromEntries(fields.map((field) => [field, []]))),
  ],
  ...fields.map((field): [string, Row] => [
    "match_plays_lists_of_one_length",
    written({ [field]: [...plays[field], plays[field][5] ?? 0] }),
  ]),
  ["match_plays_kinds_not_blank", written(changed({ kinds: [5, ""] }))],
  ["match_plays_kinds_not_blank", written(changed({ kinds: [5, "\u200B"] }))],
  ["match_plays_two_players", written(changed({ other_player_ids: [5, 4] }))],
  ["match_plays_sides_known", written(changed({ sides: [5, 3] }))],
  ["match_plays_sides_known", written(changed({ sides: [5, -1] }))],
  ["match_plays_players_from_0", written(changed({ player_ids: [5, -1] }))],
  [
    "match_plays_players_from_0",
    written(changed({ other_player_ids: [5, -1] })),
  ],
  ["match_plays_player_of_a_side", written(changed({ sides: [5, 0] }))],
  ["match_plays_other_player_second", written(changed({ player_ids: [0, 0] }))],
  ["match_plays_places_on_court", written(changed({ xs_cm: [5, -2] }))],
  ["match_plays_places_on_court", written(changed({ ys_cm: [5, -2] }))],
  ["match_plays_places_on_court", written(changed({ ys_cm: [5, 2801] }))],
  ["match_plays_places_on_court", written(changed({ xs_cm: [5, 1501] }))],
  // Half a place, on either side.
  ["match_plays_places_whole", written(changed({ xs_cm: [5, -1] }))],
  ["match_plays_places_whole", written(changed({ ys_cm: [5, -1] }))],
  ["match_plays_places_whole", written(changed({ xs_cm: [3, 0] }))],
  ["match_plays_periods_from_1", written(changed({ periods: [5, 0] }))],
  ["match_plays_clocks_from_0", written(changed({ clocks_seconds: [5, -1] }))],
  ["match_plays_scores_from_0", written(changed({ home_scores: [5, -1] }))],
  ["match_plays_scores_from_0", written(changed({ away_scores: [5, -1] }))],
];

const refusedStatistics: [rule: string, change: Row][] = [
  ["player_match_statistics_match_id_fkey", { match_id: 99 }],
  ["player_match_statistics_player_id_fkey", { player_id: 99 }],
  ...Object.keys(statistics)
    .filter((name) => !["match_id", "player_id", "plus_minus"].includes(name))
    .map((name): [string, Row] => [
      "player_match_statistics_figures_from_0",
      { [name]: -1 },
    ]),
  ["player_match_statistics_twos_taken", { twos_made: 3 }],
  ["player_match_statistics_threes_taken", { threes_made: 5 }],
  ["player_match_statistics_free_throws_taken", { free_throws_made: 7 }],
];

describe("a finished match", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let client: Client;
  beforeAll(async () => {
    database = await openDisposable("finished");
    client = database.client;
    await insertLeague(client);
    await insertPlayers(client, 4);
    await insert(client, "matches", { ...match, ...result });
  }, 60_000);
  afterAll(() => database.close());

  it.each(refusedPlays)("%s refuses %j", async (rule, change) => {
    expect(
      await refusal(client, "match_plays", { ...matchPlays, ...change }),
    ).toBe(rule);
  });
  it.each(refusedStatistics)("%s refuses %j", async (rule, change) => {
    expect(
      await refusal(client, "player_match_statistics", {
        ...statistics,
        ...change,
      }),
    ).toBe(rule);
  });

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(client, ["match_plays"])).sort()).toEqual(
      [...new Set(refusedPlays.map(([rule]) => rule))].sort(),
    );
    expect((await rulesOf(client, ["player_match_statistics"])).sort()).toEqual(
      [...new Set(refusedStatistics.map(([rule]) => rule))].sort(),
    );
  });

  it("requires every column", async () => {
    expect(
      await optionalColumns(client, ["match_plays", "player_match_statistics"]),
    ).toEqual([]);
  });

  it("names a player's figures as the live row orders them", async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT attname AS name FROM pg_attribute
       WHERE attrelid = 'player_match_statistics'::regclass AND attnum > 0
         AND attgenerated = '' AND attname NOT IN ('match_id', 'player_id')
       ORDER BY attnum`,
    );
    expect(rows.map(({ name }) => name)).toEqual(
      JSON.parse(
        readFileSync(
          join(__dirname, "../../../../docs/live-statistics.json"),
          "utf8",
        ),
      ),
    );
  });

  it("is written once by the engine, and read back equal by the API", async () => {
    const engine = await database.connectAs("bta_engine");
    const api = await database.connectAs("bta_api");
    try {
      await insert(engine, "match_plays", matchPlays);
      await insert(engine, "player_match_statistics", statistics);
      const read = async (table: string) =>
        (await api.query<Row>(`SELECT * FROM ${table}`)).rows;
      expect(await read("match_plays")).toEqual([matchPlays]);
      expect(await read("player_match_statistics")).toEqual([
        { ...statistics, points: 2 * 1 + 3 * 3 + 5 },
      ]);
      expect(await refusal(client, "match_plays", matchPlays)).toBe(
        "match_plays_pkey",
      );
      expect(await refusal(client, "player_match_statistics", statistics)).toBe(
        "player_match_statistics_pkey",
      );
      for (const table of ["match_plays", "player_match_statistics"]) {
        for (const statement of [
          `UPDATE ${table} SET match_id = 1`,
          `DELETE FROM ${table}`,
        ]) {
          await expect(engine.query(statement)).rejects.toMatchObject({
            code: "42501",
          });
        }
      }
    } finally {
      await engine.end();
      await api.end();
    }
  });

  it("is a forfeit without plays or statistics", () =>
    undone(client, async () => {
      await insert(client, "matches", {
        ...match,
        id: 2,
        home_team_id: 2,
        away_team_id: 3,
        status: "forfeit",
        home_score: 20,
        away_score: 0,
      });
      const { rows } = await client.query(
        `SELECT status, kinds, seconds FROM matches
           LEFT JOIN match_plays ON match_plays.match_id = id
           LEFT JOIN player_match_statistics s ON s.match_id = id
         WHERE id = 2`,
      );
      expect(rows).toEqual([{ status: "forfeit", kinds: null, seconds: null }]);
    }));
});
