// What the tables of players and registrations refuse, and which heights they let the API see.
import type { Client } from "pg";
import {
  insert,
  openDisposable,
  optionalColumns,
  refusal,
  type Row,
  rulesOf,
} from "./disposable";

const tables = ["players", "registrations"];
const season = {
  year: 2026,
  rules_version: 1,
  tie_decisions: "[]",
  heights_measured_on: "2026-09-01",
};
const kind = { season: 2026, category: "U18", gender: "female" };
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
const pool = { ...kind, id: 1, championship_id: 1, letter: "A" };
const team = { ...kind, id: 1, club_id: 1, number: 1, pool_id: 1 };
const born = { gender: "female", birth_date: "2009-05-17" };
const player = { ...born, id: 1, name: "Zoé L'Hévéder", position: "PG" };
const registration = {
  ...kind,
  ...born,
  player_id: 1,
  club_id: 1,
  height_cm: 171,
  team_id: 1,
  shirt: 7,
};
const others: Record<string, Row> = {
  players: { ...player, id: 3 },
  registrations: { ...registration, player_id: 2, shirt: 8 },
};
const alone = { team_id: null, shirt: null };

const refused: [rule: string, table: string, change: Row][] = [
  ["players_id_from_1", "players", { id: 0 }],
  ["players_name_not_blank", "players", { name: "" }],
  ["players_name_not_blank", "players", { name: " \u200b-" }],
  ["players_gender_known", "players", { gender: "mixed" }],
  ...["0009-05-17", "1899-12-31", "3000-01-01", "-infinity", "infinity"].map(
    (birth_date): [string, string, Row] => [
      "players_birth_date_in_our_time",
      "players",
      { birth_date },
    ],
  ),
  ["players_position_known", "players", { position: "G" }],
  ["players_position_known", "players", { position: "pg" }],
  ["registrations_season_fkey", "registrations", { ...alone, season: 2025 }],
  ["registrations_club_id_fkey", "registrations", { ...alone, club_id: 9999 }],
  [
    "registrations_category_known",
    "registrations",
    { ...alone, category: "U17" },
  ],
  ["registrations_height_100_to_230_cm", "registrations", { height_cm: 99 }],
  ["registrations_height_100_to_230_cm", "registrations", { height_cm: 231 }],
  ["registrations_shirt_0_to_99", "registrations", { shirt: -1 }],
  ["registrations_shirt_0_to_99", "registrations", { shirt: 100 }],
  [
    "registrations_shirt_and_team_or_neither",
    "registrations",
    { team_id: null },
  ],
  ["registrations_shirt_and_team_or_neither", "registrations", { shirt: null }],
  ["registrations_one_per_shirt", "registrations", { shirt: 7 }],
  ["registrations_same_as_player", "registrations", { player_id: 9 }],
  [
    "registrations_same_as_player",
    "registrations",
    { ...alone, gender: "male" },
  ],
  // A birth date of its own would publish the height of a minor.
  [
    "registrations_same_as_player",
    "registrations",
    { birth_date: "2008-05-17" },
  ],
  ["registrations_same_as_team", "registrations", { team_id: 9 }],
  ["registrations_same_as_team", "registrations", { club_id: 2 }],
  ["registrations_same_as_team", "registrations", { season: 2027 }],
  ["registrations_same_as_team", "registrations", { category: "Seniors" }],
  // The player's gender, in a team of the other one.
  ["registrations_same_as_team", "registrations", { team_id: 2 }],
];

describe("players and registrations", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  let client: Client;
  beforeAll(async () => {
    database = await openDisposable("players");
    client = database.client;
    await insert(client, "seasons", season);
    await insert(client, "seasons", {
      ...season,
      year: 2027,
      heights_measured_on: "2027-09-01",
    });
    for (const [id, gender] of [
      [1, "female"],
      [2, "male"],
    ] as const) {
      await insert(client, "championships", { ...championship, id, gender });
      await insert(client, "pools", {
        ...pool,
        id,
        championship_id: id,
        gender,
      });
      await insert(client, "teams", { ...team, id, pool_id: id, gender });
    }
    await insert(client, "players", player);
    await insert(client, "players", { ...player, id: 2 });
    await insert(client, "registrations", registration);
  }, 60_000);
  afterAll(() => database.close());

  /** What `work` does is undone after it. */
  async function undone(work: () => Promise<unknown>) {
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

  it.each([
    ["no team", alone],
    ["the shirt 0", { shirt: 0 }],
    ["the shirt 99", { shirt: 99 }],
    ["a height of 100 cm", { height_cm: 100 }],
    ["a height of 230 cm", { height_cm: 230 }],
  ])("accepts a registration with %s", (_, change) =>
    undone(() =>
      insert(client, "registrations", { ...others.registrations, ...change }),
    ),
  );

  it("accepts many players without a team in one club", () =>
    undone(async () => {
      await insert(client, "players", others.players ?? {});
      for (const player_id of [2, 3]) {
        await insert(client, "registrations", {
          ...others.registrations,
          ...alone,
          player_id,
        });
      }
    }));

  it("refuses a second registration of a player in a season", async () => {
    const again = { ...others.registrations, player_id: 1 };
    expect(await refusal(client, "registrations", again)).toBe(
      "registrations_pkey",
    );
  });

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(client, tables)).sort()).toEqual(
      // It holds because `id` is a primary key already: a composite key needs it to exist.
      [...new Set(refused.map(([rule]) => rule)), "players_copied_key"].sort(),
    );
  });

  it("requires every column but the team, the shirt and the public height", async () => {
    expect(await optionalColumns(client, tables)).toEqual([
      "registrations.public_height_cm",
      "registrations.team_id",
      "registrations.shirt",
    ]);
  });

  it("keeps a name to search without case, accents or punctuation", async () => {
    const { rows } = await client.query(
      "SELECT search_text FROM players WHERE id = 1",
    );
    expect(rows).toEqual([{ search_text: "zoe l heveder" }]);
  });

  // Seniors, among whom a player of 17 may play: the category says nothing of the age.
  describe("a height", () => {
    let engine: Client;
    let reader: Client;
    beforeAll(async () => {
      engine = await database.connectAs("bta_engine");
      reader = await database.connectAs("bta_api");
      // The three birthdays around the day of 2010, and each year until all are 28.
      for (let year = 2010; year <= 2020; year++) {
        await insert(engine, "seasons", {
          ...season,
          year,
          heights_measured_on: `${String(year)}-09-01`,
        });
      }
      for (const [id, birth_date] of [
        [11, "1992-08-31"],
        [12, "1992-09-01"],
        [13, "1992-09-02"],
      ] as const) {
        await insert(engine, "players", { ...player, id, birth_date });
        for (let year = 2010; year <= 2020; year++) {
          await insert(engine, "registrations", {
            ...registration,
            ...alone,
            category: "Seniors",
            player_id: id,
            birth_date,
            season: year,
            height_cm: 180 + year - 2010,
          });
        }
      }
    });
    afterAll(async () => {
      await engine.end();
      await reader.end();
    });

    const heights = async (year: number) => {
      const { rows } = await reader.query<{
        player_id: number;
        height: number | null;
      }>(
        `SELECT player_id, public_height_cm AS height FROM registrations
         WHERE season = $1 ORDER BY player_id`,
        [year],
      );
      return rows;
    };

    // Today every one of them is over 30, and each has ten later seasons.
    it("measured the day before the 18th birthday is still hidden years later", async () => {
      expect(await heights(2010)).toEqual([
        { player_id: 11, height: 180 },
        { player_id: 12, height: 180 },
        { player_id: 13, height: null },
      ]);
    });

    it("measured the next years is public, without showing the hidden one", async () => {
      expect(await heights(2011)).toEqual([
        { player_id: 11, height: 181 },
        { player_id: 12, height: 181 },
        { player_id: 13, height: 181 },
      ]);
      expect((await heights(2020))[2]).toEqual({ player_id: 13, height: 190 });
      expect((await heights(2010))[2]).toEqual({ player_id: 13, height: null });
    });

    it("is public exactly if the season's measuring day is on or after the 18th birthday", async () => {
      const { rows } = await reader.query(
        `SELECT count(*)::int AS registrations, count(*) FILTER (WHERE
           (public_height_cm IS NOT NULL) <>
           (age(heights_measured_on, players.birth_date) >= interval '18 years'))::int AS wrong
         FROM registrations JOIN seasons ON year = season JOIN players ON id = player_id`,
      );
      expect(rows).toEqual([{ registrations: 34, wrong: 0 }]);
    });

    // The whole key, as Prisma joins the two tables.
    it("is read by the API from the player", async () => {
      const { rows } = await reader.query(
        `SELECT name, public_height_cm FROM players JOIN registrations
           ON (player_id, registrations.gender, registrations.birth_date)
            = (id, players.gender, players.birth_date)
         WHERE id = 13 AND season = 2011`,
      );
      expect(rows).toEqual([{ name: player.name, public_height_cm: 181 }]);
    });

    it.each([
      "SELECT height_cm FROM registrations",
      "SELECT * FROM registrations",
      "SELECT max(height_cm) FROM registrations WHERE player_id = 13",
      "SELECT player_id FROM registrations WHERE height_cm > 175",
    ])("cannot be read by the API as measured: %s", async (statement) => {
      await expect(reader.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });

    it("cannot be declared public by who writes it", async () => {
      await expect(
        insert(engine, "registrations", {
          ...others.registrations,
          public_height_cm: 171,
        }),
      ).rejects.toMatchObject({ code: "428C9" });
    });

    it.each([
      "UPDATE players SET birth_date = '1980-01-01'",
      "UPDATE registrations SET season = 2020",
      "DELETE FROM players",
      "DELETE FROM registrations",
    ])("is never changed by the engine: %s", async (statement) => {
      await expect(engine.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });
  });
});
