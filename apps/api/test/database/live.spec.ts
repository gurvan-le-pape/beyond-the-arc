// What the tables of a match being played refuse, and what each program may do with them.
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

/** The figures of a player in a live row, in their order. */
const figures = JSON.parse(
  readFileSync(
    join(__dirname, "../../../../docs/live-statistics.json"),
    "utf8",
  ),
) as string[];

const list = (values: number[]) => `{${values.join(",")}}`;
const upTo = (last: number) =>
  Array.from({ length: last }, (_, index) => index + 1);
// Different for every player and figure, plus-minus below zero.
const statisticsOf = (players: number, length = figures.length) =>
  upTo(players).flatMap((player) =>
    upTo(length).map((figure) =>
      figures[figure - 1] === "plus_minus" ? -player : player * 20 + figure,
    ),
  );

// Match 1 is being played: 12 players so far, 10 of them on court.
const live = {
  match_id: 1,
  clock_seconds: 432,
  home_periods: "{20,11}",
  away_periods: "{12,19}",
  on_court: list(upTo(10)),
  player_ids: list(upTo(12)),
  statistics: list(statisticsOf(12)),
  engine_notes_version: 1,
  engine_notes: '{"possession":"home"}',
};
const otherLive = { ...live, match_id: 2 };

const play = {
  match_id: 1,
  number: 1,
  kind: "made_layup",
  side: "home",
  player_id: 1,
  other_player_id: 2,
  x_cm: 750,
  y_cm: 160,
  period: 1,
  clock_seconds: 588,
  home_score: 2,
  away_score: 0,
  occurred_at: "2026-09-18T18:30:12Z",
};
const otherPlay = { ...play, number: 2 };
const nobody = { side: null, player_id: null, other_player_id: null };
const nowhere = { x_cm: null, y_cm: null };

const refusedLive: [rule: string, change: Row][] = [
  ["live_matches_match_id_fkey", { match_id: 99 }],
  ["live_matches_clock_from_0", { clock_seconds: -1 }],

  ["live_matches_home_periods_whole", { home_periods: "{20,NULL}" }],
  ["live_matches_home_periods_whole", { home_periods: "{20,-1}" }],
  ["live_matches_home_periods_whole", { home_periods: "{{20,11}}" }],
  ["live_matches_away_periods_whole", { away_periods: "{NULL,19}" }],
  ["live_matches_away_periods_whole", { away_periods: "{-1,19}" }],
  ["live_matches_away_periods_whole", { away_periods: "{{12,19}}" }],
  ["live_matches_in_a_period", { home_periods: "{}", away_periods: "{}" }],
  ["live_matches_same_periods", { home_periods: "{20}" }],
  ["live_matches_same_periods", { away_periods: "{}" }],

  ["live_matches_on_court_whole", { on_court: "{1,2,3,4,5,6,7,8,9,NULL}" }],
  ["live_matches_on_court_whole", { on_court: "{{1,2},{3,4}}" }],
  ["live_matches_4_to_10_on_court", { on_court: "{}" }],
  ["live_matches_4_to_10_on_court", { on_court: "{1,2,3}" }],
  ["live_matches_4_to_10_on_court", { on_court: list(upTo(11)) }],
  ["live_matches_on_court_without_repeat", { on_court: "{1,1,2,3}" }],
  [
    "live_matches_players_without_repeat",
    { player_ids: list([1, ...upTo(11)]) },
  ],
  ["live_matches_players_on_court", { on_court: "{1,2,3,4,5,6,7,8,9,13}" }],
  ["live_matches_players_on_court", { player_ids: "{}", statistics: "{}" }],

  [
    "live_matches_players_whole",
    {
      player_ids: `{${upTo(12).join(",")},NULL}`,
      statistics: list(statisticsOf(13)),
    },
  ],
  [
    "live_matches_players_whole",
    { player_ids: `{{${upTo(6).join(",")}},{7,8,9,10,11,12}}` },
  ],
  [
    "live_matches_statistics_whole",
    { statistics: `{${statisticsOf(12).slice(1).join(",")},NULL}` },
  ],
  [
    "live_matches_statistics_whole",
    { statistics: `{{${statisticsOf(12).join(",")}}}` },
  ],
  ["live_matches_15_figures_a_player", { statistics: "{}" }],
  [
    "live_matches_15_figures_a_player",
    { statistics: list(statisticsOf(12).slice(1)) },
  ],
  [
    "live_matches_15_figures_a_player",
    { statistics: list(statisticsOf(12, 16)) },
  ],
  ["live_matches_15_figures_a_player", { statistics: list(statisticsOf(11)) }],

  ["live_matches_notes_version_from_1", { engine_notes_version: 0 }],
  ...["null", "[]", '"notes"'].map((engine_notes): [string, Row] => [
    "live_matches_notes_an_object",
    { engine_notes },
  ]),
];

const refusedPlays: [rule: string, change: Row][] = [
  ["live_plays_match_id_fkey", { match_id: 2 }],
  ["live_plays_number_from_1", { number: 0 }],
  ["live_plays_kind_not_blank", { kind: "" }],
  ["live_plays_kind_not_blank", { kind: "\u200B" }],
  ["live_plays_side_known", { side: "both" }],
  ["live_plays_side_known", { side: "" }],
  ["live_plays_player_id_fkey", { player_id: 99 }],
  ["live_plays_other_player_id_fkey", { other_player_id: 99 }],
  ["live_plays_player_of_a_side", { side: null }],
  ["live_plays_other_player_second", { player_id: null }],
  ["live_plays_two_players", { other_player_id: 1 }],
  ["live_plays_place_whole", { x_cm: null }],
  ["live_plays_place_whole", { y_cm: null }],
  ["live_plays_place_on_court", { x_cm: -1 }],
  ["live_plays_place_on_court", { y_cm: -1 }],
  ["live_plays_place_on_court", { x_cm: 1501 }],
  ["live_plays_place_on_court", { y_cm: 2801 }],
  ["live_plays_period_from_1", { period: 0 }],
  ["live_plays_clock_from_0", { clock_seconds: -1 }],
  ["live_plays_score_from_0", { home_score: -1 }],
  ["live_plays_score_from_0", { away_score: -1 }],
  ["live_plays_at_a_time", { occurred_at: "-infinity" }],
  ["live_plays_at_a_time", { occurred_at: "infinity" }],
  ["live_plays_at_a_time", { written_at: "infinity" }],
  // The time it is written is the database's own.
  ["live_plays_never_written_ahead", { occurred_at: "2999-01-01T00:00:00Z" }],
  [
    "live_plays_never_written_ahead",
    { written_at: "2026-09-18T18:30:11.999999Z" },
  ],
];

describe("a match being played", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let client: Client;
  beforeAll(async () => {
    database = await openDisposable("live");
    client = database.client;
    await insertLeague(client);
    await insertPlayers(client, 12);
    await insert(client, "matches", { ...match, status: "live" });
    await insert(client, "matches", {
      ...match,
      id: 2,
      home_team_id: 2,
      away_team_id: 3,
      status: "live",
    });
    await insert(client, "live_matches", live);
    await insert(client, "live_plays", play);
  }, 60_000);
  afterAll(() => database.close());

  it.each(refusedLive)("%s refuses %j", async (rule, change) => {
    expect(
      await refusal(client, "live_matches", { ...otherLive, ...change }),
    ).toBe(rule);
  });
  it.each(refusedPlays)("%s refuses %j", async (rule, change) => {
    expect(
      await refusal(client, "live_plays", { ...otherPlay, ...change }),
    ).toBe(rule);
  });

  it("has one row for a match, and one for each number of a play", async () => {
    expect(await refusal(client, "live_matches", live)).toBe(
      "live_matches_pkey",
    );
    expect(await refusal(client, "live_plays", play)).toBe("live_plays_pkey");
  });

  it.each<[string, Row]>([
    ["in its second period", {}],
    ["at its first second", { home_periods: "{0}", away_periods: "{0}" }],
    [
      "in an overtime",
      { home_periods: "{20,11,14,16,2}", away_periods: "{12,19,14,16,0}" },
    ],
    ["at the end of a period", { clock_seconds: 0 }],
    ["with two players left a side", { on_court: "{1,2,11,12}" }],
  ])("accepts a match %s", (_, change) =>
    undone(client, () =>
      insert(client, "live_matches", { ...otherLive, ...change }),
    ),
  );

  it.each<[string, Row]>([
    ["with two players and a place", {}],
    ["with one player", { other_player_id: null }],
    ["at the corner of the court", { x_cm: 0, y_cm: 0 }],
    ["of a side, without a player", { ...nobody, ...nowhere, side: "away" }],
    ["of nobody", { ...nobody, ...nowhere, kind: "quarter_end" }],
  ])("accepts a play %s", (_, change) =>
    undone(client, () =>
      insert(client, "live_plays", { ...otherPlay, ...change }),
    ),
  );

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(client, ["live_matches"])).sort()).toEqual(
      [...new Set(refusedLive.map(([rule]) => rule))].sort(),
    );
    expect((await rulesOf(client, ["live_plays"])).sort()).toEqual(
      [...new Set(refusedPlays.map(([rule]) => rule))].sort(),
    );
  });

  it("requires every column but a play's side, players and place", async () => {
    expect(await optionalColumns(client, ["live_matches"])).toEqual([]);
    expect(await optionalColumns(client, ["live_plays"])).toEqual([
      "live_plays.side",
      "live_plays.player_id",
      "live_plays.other_player_id",
      "live_plays.x_cm",
      "live_plays.y_cm",
    ]);
  });

  describe("the two programs", () => {
    let engine: Client;
    let api: Client;
    beforeAll(async () => {
      engine = await database.connectAs("bta_engine");
      api = await database.connectAs("bta_api");
    });
    afterAll(async () => {
      await engine.end();
      await api.end();
    });

    it("the API reads what the engine wrote, period and scores worked out", async () => {
      const { rows } = await api.query(
        `SELECT clock_seconds, period, live.home_score, live.away_score, on_court, player_ids,
           statistics
         FROM live_matches live JOIN matches ON matches.id = match_id WHERE match_id = 1`,
      );
      expect(rows).toEqual([
        {
          clock_seconds: 432,
          period: 2,
          home_score: 31,
          away_score: 31,
          on_court: upTo(10),
          player_ids: upTo(12),
          statistics: statisticsOf(12),
        },
      ]);
    });

    it.each([
      "SELECT engine_notes FROM live_matches",
      "SELECT engine_notes_version FROM live_matches",
      "SELECT * FROM live_matches",
      "SELECT live_matches FROM live_matches",
      "SELECT count(*) FROM live_matches WHERE engine_notes IS NOT NULL",
      "COPY live_matches TO STDOUT",
      "UPDATE live_matches SET clock_seconds = 0",
      "DELETE FROM live_plays",
    ])("refuses to the API: %s", async (statement) => {
      await expect(api.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });

    it.each([
      "UPDATE live_matches SET match_id = 2",
      "UPDATE live_plays SET home_score = 3",
      "DELETE FROM live_plays",
      `INSERT INTO live_plays (match_id, number, kind, period, clock_seconds, home_score,
         away_score, occurred_at, written_at)
       VALUES (1, 2, 'quarter_end', 1, 0, 2, 0, '2999-01-01', '2999-01-02')`,
    ])("refuses to the engine: %s", async (statement) => {
      await expect(engine.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });

    it("the engine plays on, then removes the row and its plays", () =>
      undone(engine, async () => {
        await insert(engine, "live_plays", otherPlay);
        await engine.query(
          `UPDATE live_matches SET clock_seconds = 420, home_periods = '{20,14}',
             on_court = on_court, player_ids = player_ids, statistics = statistics,
             engine_notes_version = 2, engine_notes = '{}' WHERE match_id = 1`,
        );
        const { rows } = await engine.query(
          "SELECT home_score, engine_notes FROM live_matches WHERE match_id = 1",
        );
        expect(rows).toEqual([{ home_score: 34, engine_notes: {} }]);
        await engine.query("DELETE FROM live_matches WHERE match_id = 1");
        const left = await engine.query("SELECT FROM live_plays");
        expect(left.rowCount).toBe(0);
      }));

    it("the engine gives a match up, and keeps its row and its plays", () =>
      undone(engine, async () => {
        await engine.query(
          "UPDATE matches SET status = 'no_result' WHERE id = 1",
        );
        const { rows } = await engine.query(
          `SELECT status, matches.home_score, live_matches.period, engine_notes, number
           FROM matches JOIN live_matches ON live_matches.match_id = id
             JOIN live_plays ON live_plays.match_id = id`,
        );
        expect(rows).toEqual([
          {
            status: "no_result",
            home_score: null,
            period: 2,
            engine_notes: { possession: "home" },
            number: 1,
          },
        ]);
      }));
  });
});
