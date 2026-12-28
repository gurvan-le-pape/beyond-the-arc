// What the tables of seasons, championships, pools and teams refuse, and what a season's row
// keeps of the ties that decided who moved.
import { createHash } from "node:crypto";
import { Client } from "pg";
import {
  insert,
  openDisposable,
  optionalColumns,
  refusal,
  type Row,
  rulesOf,
} from "./disposable";

const tables = ["seasons", "championships", "pools", "teams"];
const tie = {
  pool: 1,
  teams: [3, 1, 2, 4],
  separated_by: ["draw", "points_scored", "wins_between"],
  draws: [[1, 3]],
};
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
  up_sure: 1,
  up_shared: 1,
  up_rivals: 3,
  down_sure: 0,
  down_shared: 0,
};
const pool = { ...kind, id: 1, championship_id: 1, letter: "A" };
const team = { ...kind, id: 1, club_id: 1, number: 1, pool_id: 1 };
const others: Record<string, Row> = {
  seasons: { ...season, year: 2028, heights_measured_on: "2028-09-01" },
  championships: { ...championship, id: 2, division: 2 },
  pools: { ...pool, id: 2, letter: "B" },
  teams: { ...team, id: 2, number: 2 },
};
const national = { league_id: null, committee_id: null };
const ties = (...list: unknown[]) => ({ tie_decisions: JSON.stringify(list) });

const refused: [rule: string, table: string, change: Row][] = [
  [
    "seasons_year_four_digits",
    "seasons",
    { year: 28, heights_measured_on: "0028-09-01" },
  ],
  // No date has a year 0.
  ["seasons_heights_measured_on_1_september", "seasons", { year: 0 }],
  ["seasons_rules_version_from_1", "seasons", { rules_version: 0 }],
  ...["2028-08-31", "2028-09-02", "2029-09-01", "2027-09-01"].map(
    (day): [string, string, Row] => [
      "seasons_heights_measured_on_1_september",
      "seasons",
      { heights_measured_on: day },
    ],
  ),
  ...[
    { tie_decisions: "null" },
    { tie_decisions: "{}" },
    { tie_decisions: '"draw"' },
    ties(null),
    ties([]),
    ties({}),
    ties({ ...tie, note: "x" }),
    ties({ ...tie, pool: undefined }),
    ties({ ...tie, pool: null }),
    ties({ ...tie, pool: "1" }),
    ties({ ...tie, pool: 0 }),
    ties({ ...tie, pool: 1.5 }),
    ties({ ...tie, teams: undefined }),
    ties({ ...tie, teams: 3 }),
    ties({ ...tie, teams: [], separated_by: [], draws: [] }),
    ties({ ...tie, teams: [3], separated_by: [], draws: [] }),
    ties({ ...tie, teams: [3, 1, 2, null] }),
    ties({ ...tie, teams: [3, 1, 2, "4"] }),
    ties({ ...tie, teams: [3, 1, 2, -4] }),
    ties({ ...tie, teams: [3, 1, 2, 3] }),
    ties({ ...tie, separated_by: undefined }),
    ties({ ...tie, separated_by: null }),
    ties({ ...tie, separated_by: ["draw", "points_scored"] }),
    ties({ ...tie, separated_by: ["draw", "points_scored", null] }),
    ties({ ...tie, separated_by: ["draw", "points_scored", "id"] }),
    ties({ ...tie, draws: undefined }),
    ties({ ...tie, draws: null }),
    ties({ ...tie, draws: [] }),
    ties({ ...tie, draws: [[3, 1]] }),
    ties({ ...tie, draws: [[1, 2]] }),
    ties({
      ...tie,
      draws: [
        [1, 3],
        [2, 4],
      ],
    }),
    ties({ ...tie, draws: [[1, 3, null]] }),
    ties({ ...tie, pool: 2147483648 }),
    ties({ ...tie, teams: [3, 1, 2, 2147483648] }),
    ties({
      pool: 1,
      teams: [10, 9, 1, 2],
      separated_by: ["draw", "points_scored", "draw"],
      draws: [
        [1, 2],
        [9, 10],
      ],
    }),
    // Equal numbers, which JavaScript cannot write apart.
    {
      tie_decisions: JSON.stringify([tie]).replace("[[1,3]]", "[[1.0,3]]"),
    },
    { tie_decisions: JSON.stringify([tie]).replace("[3,1,", "[3.0,1,") },
    ties(tie, { ...tie, pool: 2 }),
  ].map((change): [string, string, Row] => [
    "seasons_tie_decisions_whole",
    "seasons",
    change,
  ]),
  ["championships_season_fkey", "championships", { season: 2026 }],
  ["championships_league_id_fkey", "championships", { league_id: 99 }],
  [
    "championships_committee_id_fkey",
    "championships",
    { league_id: null, committee_id: 999 },
  ],
  ["championships_one_organiser", "championships", { committee_id: 1 }],
  ["championships_category_known", "championships", { category: "U17" }],
  ["championships_gender_known", "championships", { gender: "mixed" }],
  ["championships_division_from_1", "championships", { division: 0 }],
  ...["up_sure", "down_sure", "down_shared"].map(
    (places): [string, string, Row] => [
      "championships_places_not_negative",
      "championships",
      { [places]: -1 },
    ],
  ),
  [
    "championships_fewer_shared_places_than_rivals",
    "championships",
    { up_shared: 0 },
  ],
  [
    "championships_fewer_shared_places_than_rivals",
    "championships",
    { up_rivals: 0 },
  ],
  [
    "championships_fewer_shared_places_than_rivals",
    "championships",
    { up_shared: 3 },
  ],
  [
    "championships_fewer_shared_places_than_rivals",
    "championships",
    { up_shared: -1 },
  ],
  [
    "championships_one_per_organiser_and_division",
    "championships",
    { division: 1 },
  ],
  [
    "championships_one_per_organiser_and_division",
    "championships",
    { ...national, division: 1 },
  ],
  ["pools_letter_a_to_z", "pools", { letter: "b" }],
  ["pools_letter_a_to_z", "pools", { letter: "É" }],
  ["pools_letter_a_to_z", "pools", { letter: "" }],
  ["pools_one_per_letter", "pools", { letter: "A" }],
  ["pools_same_as_championship", "pools", { championship_id: 9 }],
  ["pools_same_as_championship", "pools", { season: 2026 }],
  ["pools_same_as_championship", "pools", { category: "U13" }],
  ["pools_same_as_championship", "pools", { gender: "male" }],
  ["teams_club_id_fkey", "teams", { club_id: 9999 }],
  ["teams_number_from_1", "teams", { number: 0 }],
  ["teams_reason_known", "teams", { reason: "draw" }],
  ["teams_reason_known", "teams", { reason: "" }],
  ["teams_one_per_number", "teams", { number: 1 }],
  ["teams_same_as_pool", "teams", { pool_id: 9 }],
  ["teams_same_as_pool", "teams", { season: 2026 }],
  ["teams_same_as_pool", "teams", { category: "U13" }],
  ["teams_same_as_pool", "teams", { gender: "male" }],
];
// They hold because `id` is a primary key already: a composite key needs them to exist.
const keysOnly = [
  "championships_copied_key",
  "pools_copied_key",
  "teams_copied_key",
  "teams_pool_key",
];

describe("seasons, championships, pools and teams", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let client: Client;
  beforeAll(async () => {
    database = await openDisposable("seasons");
    client = database.client;
    await insert(client, "seasons", season);
    await insert(client, "championships", championship);
    await insert(client, "championships", {
      ...championship,
      ...national,
      id: 3,
    });
    await insert(client, "pools", pool);
    await insert(client, "teams", team);
  }, 60_000);
  afterAll(() => database.close());

  /** What `work` does is undone after it. */
  async function undone(work: () => Promise<void>) {
    await client.query("BEGIN");
    try {
      await work();
    } finally {
      await client.query("ROLLBACK");
    }
  }

  it.each(refused)(
    "%s refuses a row of %s with %j",
    async (rule, table, change) => {
      const row = { ...others[table], ...change };
      expect(await refusal(client, table, row)).toBe(rule);
    },
  );

  it("accepts each of those rows without its mistake", () =>
    undone(async () => {
      for (const table of tables) {
        await insert(client, table, others[table] ?? {});
      }
    }));

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(client, tables)).sort()).toEqual(
      [...new Set(refused.map(([rule]) => rule)), ...keysOnly].sort(),
    );
  });

  it("requires every column but the organiser's and the reason", async () => {
    expect(await optionalColumns(client, tables)).toEqual([
      "championships.league_id",
      "championships.committee_id",
      "teams.reason",
    ]);
  });

  it.each([
    "not_among_best",
    "club_already_above",
    "place_free",
    "relegation_cancelled",
    "made_room",
    "first_team_came_down",
    "league_took_over",
    "own_league_opened",
  ])("accepts a team whose reason is %s", (reason) =>
    undone(() =>
      insert(client, "teams", { ...others.teams, reason }).then(
        () => undefined,
      ),
    ),
  );

  it("works out the level of a championship from its organiser", () =>
    undone(async () => {
      await insert(client, "championships", {
        ...championship,
        id: 4,
        league_id: null,
        committee_id: 1,
      });
      const { rows } = await client.query(
        "SELECT id, level FROM championships ORDER BY id",
      );
      expect(rows).toEqual([
        { id: 1, level: "regional" },
        { id: 3, level: "national" },
        { id: 4, level: "departmental" },
      ]);
    }));

  it.each([
    ["none", []],
    [
      "one criterion for two teams",
      [{ pool: 1, teams: [2, 1], separated_by: ["wins_between"], draws: [] }],
    ],
    [
      "a draw between all",
      [
        {
          pool: 1,
          teams: [3, 1, 2],
          separated_by: ["draw", "draw"],
          draws: [[1, 2, 3]],
        },
      ],
    ],
    [
      "two draws apart in one tie",
      [
        {
          pool: 1,
          teams: [10, 9, 1, 2],
          separated_by: ["draw", "difference_between", "draw"],
          draws: [
            [9, 10],
            [1, 2],
          ],
        },
      ],
    ],
    [
      "both ends of one pool",
      [
        tie,
        { pool: 1, teams: [8, 7], separated_by: ["points_scored"], draws: [] },
      ],
    ],
  ])("accepts the ties of a season: %s", (_, list) =>
    undone(() =>
      insert(client, "seasons", { ...others.seasons, ...ties(...list) }).then(
        () => undefined,
      ),
    ),
  );

  // The teams of 2027 are 9871, 9874 and 9880. Only 9874 enters 2028.
  describe("a draw, for a team that disappeared", () => {
    const old = { ...kind, pool_id: 412 };
    const decided = {
      pool: 412,
      teams: [9880, 9874, 9871],
      separated_by: ["draw", "draw"],
      draws: [[9871, 9874, 9880]],
    };
    let engine: Client;
    beforeAll(async () => {
      engine = await database.connectAs("bta_engine");
      await engine.query("BEGIN");
      await insert(engine, "pools", { ...pool, id: 412, letter: "Z" });
      for (const [index, id] of [9871, 9874, 9880].entries()) {
        await insert(engine, "teams", {
          ...old,
          id,
          club_id: 10 + index,
          number: 1,
        });
      }
      await insert(engine, "seasons", { ...others.seasons, ...ties(decided) });
      await insert(engine, "championships", {
        ...championship,
        id: 20,
        season: 2028,
      });
      await insert(engine, "pools", {
        ...pool,
        id: 420,
        championship_id: 20,
        season: 2028,
      });
      await insert(engine, "teams", {
        ...old,
        id: 9900,
        club_id: 11,
        number: 1,
        pool_id: 420,
        season: 2028,
        reason: "not_among_best",
      });
      // Later seasons may have other rules: a draw goes by those its own row names.
      await insert(engine, "seasons", {
        ...season,
        year: 2029,
        rules_version: 2,
        heights_measured_on: "2029-09-01",
      });
      await engine.query("COMMIT");
    });
    afterAll(() => engine.end());

    it("is made again from the stored seasons alone, with the same order", async () => {
      const reader = await database.connectAs("bta_api");
      const { rows } = await reader.query<{
        rules_version: number;
        season: number;
        pool: number;
        teams: number[];
        entrants: number[];
        still_there: number;
      }>(
        `SELECT s.rules_version, p.season, p.id AS pool, tie -> 'teams' AS teams, entrants,
           (SELECT count(*)::int FROM teams o JOIN teams n USING (club_id, category, gender, number)
            WHERE o.pool_id = p.id AND n.season = s.year) AS still_there
         FROM seasons s, jsonb_array_elements(tie_decisions) AS tie
         JOIN pools p ON p.id = (tie -> 'pool')::int,
         jsonb_array_elements(tie -> 'draws') AS entrants
         WHERE s.year = 2028 AND p.season = s.year - 1`,
      );
      await reader.end();
      expect(rows).toHaveLength(1);
      const [draw] = rows;
      if (!draw) return;
      const rank = (id: number) =>
        createHash("sha256")
          .update(
            [
              draw.rules_version,
              draw.season,
              draw.pool,
              draw.entrants.join(","),
              id,
            ].join("|"),
          )
          .digest("hex");
      const again = draw.entrants.toSorted((a, b) =>
        rank(a) < rank(b) ? -1 : 1,
      );
      expect(again).toEqual([9880, 9874, 9871]);
      expect(draw.teams).toEqual(again);
      expect(draw.still_there).toBe(1);
    });

    it.each([
      "UPDATE seasons SET tie_decisions = '[]'",
      "UPDATE seasons SET rules_version = 3",
      "UPDATE seasons SET heights_measured_on = heights_measured_on",
      "DELETE FROM seasons",
      "UPDATE teams SET reason = NULL",
      "DELETE FROM teams",
    ])("is never changed by the engine: %s", async (statement) => {
      await expect(engine.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });
  });
});
