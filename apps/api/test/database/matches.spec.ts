// What the table of matches refuses, and what the engine may change of a match.
import type { Client } from "pg";
import {
  insert,
  openDisposable,
  optionalColumns,
  refusal,
  type Row,
  rulesOf,
} from "./disposable";

const season = {
  year: 2027,
  rules_version: 1,
  tie_decisions: "[]",
  heights_measured_on: "2027-09-01",
};
const kind = { season: 2027, category: "U15", gender: "female" };
const championship = {
  ...kind,
  id: 1,
  league_id: 1,
  committee_id: null,
  division: 1,
  up_sure: 0,
  up_shared: 0,
  up_rivals: 0,
  down_sure: 0,
  down_shared: 0,
};
// Teams 1, 2 and 3 are in pool 1, team 4 in pool 2. Team 1 has already received team 2.
const poolOfTeam = { 1: 1, 2: 1, 3: 1, 4: 2 };
const match = {
  id: 1,
  pool_id: 1,
  round: 1,
  starts_at: "2027-09-18T18:30:00Z",
  home_team_id: 1,
  away_team_id: 2,
  status: "scheduled",
  home_score: null,
  away_score: null,
  home_periods: "{}",
  away_periods: "{}",
};
const other = { ...match, id: 2, home_team_id: 2, away_team_id: 3 };
const finished = {
  status: "finished",
  home_score: 61,
  away_score: 58,
  home_periods: "{20,11,14,16}",
  away_periods: "{12,19,0,27}",
};
const forfeit = { status: "forfeit", home_score: 20, away_score: 0 };

const refused: [rule: string, change: Row][] = [
  ["matches_round_from_1", { round: 0 }],
  ["matches_starts_at_a_time", { starts_at: "infinity" }],
  ["matches_starts_at_a_time", { starts_at: "-infinity" }],
  ["matches_home_team_of_pool", { home_team_id: 4 }],
  ["matches_away_team_of_pool", { away_team_id: 4 }],
  ["matches_away_team_of_pool", { away_team_id: 99 }],
  ["matches_two_teams", { away_team_id: 2 }],
  ["matches_one_per_direction", { home_team_id: 1, away_team_id: 2 }],
  ["matches_status_known", { status: "completed" }],
  ["matches_status_known", { status: "" }],

  // The points of each of these lists still add up to the score.
  ...[
    { home_periods: "{20,11,14,16,NULL}", away_periods: "{12,19,0,27,0}" },
    { home_periods: "{NULL,31,14,16}" },
    { home_periods: "{62,-1,0,0}" },
    { home_periods: "{{20,11},{14,16}}" },
  ].map((change): [string, Row] => [
    "matches_home_periods_whole",
    { ...finished, ...change },
  ]),
  ...[
    { away_periods: "{12,19,NULL,27}" },
    { away_periods: "{12,20,-1,27}" },
    { away_periods: "{{12,19},{0,27}}" },
  ].map((change): [string, Row] => [
    "matches_away_periods_whole",
    { ...finished, ...change },
  ]),

  // A score goes with a match that is over, and only with one.
  ...["scheduled", "live", "no_result"].map((status): [string, Row] => [
    "matches_score_only_once_over",
    { status, home_score: 61, away_score: 58 },
  ]),
  ["matches_score_only_once_over", { home_score: 0 }],
  ["matches_score_only_once_over", { ...finished, home_score: null }],
  ["matches_score_only_once_over", { ...finished, away_score: null }],
  [
    "matches_score_only_once_over",
    { ...finished, home_score: null, away_score: null },
  ],
  ["matches_score_only_once_over", { ...forfeit, away_score: null }],
  ["matches_score_only_once_over", { status: "forfeit" }],

  ...["scheduled", "live", "no_result"].map((status): [string, Row] => [
    "matches_periods_only_once_finished",
    { ...finished, status, home_score: null, away_score: null },
  ]),
  ["matches_periods_only_once_finished", { away_periods: "{0}" }],
  [
    "matches_periods_only_once_finished",
    { ...forfeit, home_periods: "{20,0,0,0}", away_periods: "{0,0,0,0}" },
  ],

  [
    "matches_finished_after_4_periods",
    { ...finished, home_periods: "{20,11,30}", away_periods: "{12,19,27}" },
  ],
  ["matches_finished_after_4_periods", { ...finished, home_periods: "{}" }],
  [
    "matches_finished_after_4_periods",
    { ...finished, home_periods: "{20,11,14,16,0}" },
  ],
  [
    "matches_finished_after_4_periods",
    { ...finished, away_periods: "{12,19,0,27,0}" },
  ],
  ["matches_finished_score_of_its_periods", { ...finished, home_score: 62 }],
  ["matches_finished_score_of_its_periods", { ...finished, away_score: 57 }],
  [
    "matches_finished_without_a_tie",
    { ...finished, away_score: 61, away_periods: "{12,19,3,27}" },
  ],
  ...[
    [20, 1],
    [21, 0],
    [0, 0],
    [20, 20],
    [61, 58],
  ].map(([home_score = 0, away_score = 0]): [string, Row] => [
    "matches_forfeit_20_to_0",
    { status: "forfeit", home_score, away_score },
  ]),
];

describe("matches", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let client: Client;
  beforeAll(async () => {
    database = await openDisposable("matches");
    client = database.client;
    await insert(client, "seasons", season);
    await insert(client, "championships", championship);
    for (const [id, letter] of [
      [1, "A"],
      [2, "B"],
    ] as const) {
      await insert(client, "pools", {
        ...kind,
        id,
        championship_id: 1,
        letter,
      });
    }
    for (const [id, pool_id] of Object.entries(poolOfTeam)) {
      await insert(client, "teams", {
        ...kind,
        id,
        club_id: id,
        number: 1,
        pool_id,
      });
    }
    await insert(client, "matches", match);
  }, 60_000);
  afterAll(() => database.close());

  /** What `work` does is undone after it. */
  async function undone(by: Client, work: () => Promise<unknown>) {
    await by.query("BEGIN");
    try {
      await work();
    } finally {
      await by.query("ROLLBACK");
    }
  }

  it.each(refused)("%s refuses %j", async (rule, change) => {
    expect(await refusal(client, "matches", { ...other, ...change })).toBe(
      rule,
    );
  });

  it.each<[string, Row]>([
    ["scheduled", {}],
    ["live", { status: "live" }],
    ["finished", finished],
    [
      "finished after two overtimes",
      {
        ...finished,
        home_score: 81,
        away_score: 79,
        home_periods: "{20,11,14,16,8,12}",
        away_periods: "{12,19,3,27,8,10}",
      },
    ],
    ["lost at home by forfeit", { ...forfeit, home_score: 0, away_score: 20 }],
    ["won at home by forfeit", forfeit],
    ["without a result", { status: "no_result" }],
    ["the other way round", { home_team_id: 2, away_team_id: 1 }],
  ])("accepts a match %s", (_, change) =>
    undone(client, () => insert(client, "matches", { ...other, ...change })),
  );

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(client, ["matches"])).sort()).toEqual(
      [...new Set(refused.map(([rule]) => rule))].sort(),
    );
  });

  it("requires every column but the two scores", async () => {
    expect(await optionalColumns(client, ["matches"])).toEqual([
      "matches.home_score",
      "matches.away_score",
    ]);
  });

  describe("the engine", () => {
    let engine: Client;
    beforeAll(async () => {
      engine = await database.connectAs("bta_engine");
    });
    afterAll(() => engine.end());

    it("plays a match to its result, and the API reads it whole", async () => {
      await engine.query("UPDATE matches SET status = 'live' WHERE id = 1");
      await engine.query(
        `UPDATE matches SET status = 'finished', home_score = 61, away_score = 58,
           home_periods = '{20,11,14,16}', away_periods = '{12,19,0,27}' WHERE id = 1`,
      );
      const reader = await database.connectAs("bta_api");
      const { rows } = await reader.query(
        `SELECT status, home_score, away_score, home_periods, away_periods
         FROM matches WHERE id = 1`,
      );
      await reader.end();
      expect(rows).toEqual([
        {
          status: "finished",
          home_score: 61,
          away_score: 58,
          home_periods: [20, 11, 14, 16],
          away_periods: [12, 19, 0, 27],
        },
      ]);
    });

    it("gives a match up, without a score, then plays it again to a result", () =>
      undone(engine, async () => {
        await insert(engine, "matches", other);
        for (const change of [
          "status = 'live'",
          "status = 'no_result'",
          "status = 'live'",
          `status = 'finished', home_score = 61, away_score = 58,
             home_periods = '{20,11,14,16}', away_periods = '{12,19,0,27}'`,
        ]) {
          const { rowCount } = await engine.query(
            `UPDATE matches SET ${change} WHERE id = 2`,
          );
          expect(rowCount).toBe(1);
        }
      }));

    it.each([
      "UPDATE matches SET home_team_id = 3",
      "UPDATE matches SET away_team_id = 3",
      "UPDATE matches SET pool_id = 2",
      "UPDATE matches SET round = 2",
      "UPDATE matches SET starts_at = now()",
      "UPDATE matches SET id = 5",
      "DELETE FROM matches",
    ])("never changes a fixture: %s", async (statement) => {
      await expect(engine.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });
  });
});
