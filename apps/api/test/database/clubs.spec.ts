// What the tables of leagues, committees and clubs refuse, and what a search reads of a club.
import {
  insert,
  localServer,
  openDisposable,
  optionalColumns,
  refusal,
  type Row,
  rulesOf,
} from "./disposable";

const tables = ["leagues", "committees", "clubs"];
const league = { id: 1, code: "ARA", name: "Alpes", address: "Bron" };
const committee = {
  id: 1,
  league_id: 1,
  code: "42",
  name: "Loire",
  address: "Saint-Étienne",
};
const club = {
  id: 1,
  committee_id: 1,
  code: "ARA0042001",
  name: "Élan de l'Œuvre",
  short_name: "Élan",
  address: "1 rue du Stade",
  postcode: "01000",
  town: "Saint-Étienne",
  latitude: 45.44,
  longitude: 4.39,
};
const others: Record<string, Row> = {
  leagues: { id: 2, code: "BFC", name: "Bourgogne", address: "Dijon" },
  committees: { ...committee, id: 2, code: "2A", name: "Corse-du-Sud" },
  clubs: { ...club, id: 2, code: "ARA0042002" },
};

const refused: [rule: string, table: string, change: Row][] = [
  ["leagues_code_three_letters", "leagues", { code: "AR" }],
  ["leagues_code_three_letters", "leagues", { code: "ara" }],
  ["leagues_code_key", "leagues", { code: league.code }],
  ["leagues_name_not_blank", "leagues", { name: " " }],
  ["leagues_name_key", "leagues", { name: league.name }],
  ["leagues_address_not_blank", "leagues", { address: "" }],
  ["committees_league_id_fkey", "committees", { league_id: 9 }],
  ["committees_code_of_department", "committees", { code: "1" }],
  ["committees_code_of_department", "committees", { code: "3A" }],
  ["committees_code_key", "committees", { code: committee.code }],
  ["committees_name_not_blank", "committees", { name: "\t" }],
  ["committees_name_key", "committees", { name: committee.name }],
  ["committees_address_not_blank", "committees", { address: " " }],
  ["clubs_committee_id_fkey", "clubs", { committee_id: 9 }],
  ["clubs_code_of_federation", "clubs", { code: "ARA42001" }],
  ["clubs_code_of_federation", "clubs", { code: "0042001ARA" }],
  ["clubs_code_key", "clubs", { code: club.code }],
  ["clubs_name_not_blank", "clubs", { name: "\u00a0" }],
  ["clubs_short_name_not_blank", "clubs", { short_name: "" }],
  ["clubs_address_not_blank", "clubs", { address: "\n" }],
  ["clubs_postcode_five_digits", "clubs", { postcode: "1000" }],
  ["clubs_postcode_five_digits", "clubs", { postcode: "2A004" }],
  ["clubs_town_not_blank", "clubs", { town: "-" }],
  ["clubs_latitude_on_earth", "clubs", { latitude: 90.1 }],
  ["clubs_latitude_on_earth", "clubs", { latitude: -90.1 }],
  ["clubs_latitude_on_earth", "clubs", { latitude: "NaN" }],
  ["clubs_longitude_on_earth", "clubs", { longitude: 180.1 }],
  ["clubs_longitude_on_earth", "clubs", { longitude: -180.1 }],
];

describe("leagues, committees and clubs", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  beforeAll(async () => {
    database = await openDisposable("clubs");
    await database.client.query("TRUNCATE leagues, committees, clubs CASCADE");
    await insert(database.client, "leagues", league);
    await insert(database.client, "committees", committee);
    await insert(database.client, "clubs", club);
  }, 60_000);
  afterAll(() => database.close());

  it.each(refused)(
    "%s refuses a row of %s with %j",
    async (rule, table, change) => {
      const row = { ...others[table], ...change };
      expect(await refusal(database.client, table, row)).toBe(rule);
    },
  );

  it("accepts each of those rows without its mistake", async () => {
    await database.client.query("BEGIN");
    for (const table of tables) {
      await insert(database.client, table, others[table] ?? {});
    }
    await database.client.query("ROLLBACK");
  });

  it("has no rule without a refused row", async () => {
    expect((await rulesOf(database.client, tables)).sort()).toEqual(
      [...new Set(refused.map(([rule]) => rule))].sort(),
    );
  });

  it("requires every column", async () => {
    expect(await optionalColumns(database.client, tables)).toEqual([]);
  });

  it("keeps the search text of a club, and nobody else writes it", async () => {
    const { rows } = await database.client.query(
      "SELECT search_text FROM clubs WHERE id = 1",
    );
    expect(rows).toEqual([
      { search_text: "elan de l oeuvre elan saint etienne 01000" },
    ]);
    await expect(
      insert(database.client, "clubs", { ...others.clubs, search_text: "x" }),
    ).rejects.toMatchObject({ code: "428C9" });
  });
});

describe("the disposable database", () => {
  it.each([
    "postgresql://bta:secret@database-rw.v1.svc:5432/btadb",
    "postgresql://localhost@db.example.com/btadb",
    "postgresql://localhost.example.com/btadb",
  ])("is never made on %s", (url) => {
    expect(() => localServer(url)).toThrow("Nothing was run");
  });
});
