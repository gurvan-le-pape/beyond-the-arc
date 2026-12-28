// What the API and the engine may do in the database, tried as their real roles
// (prisma/rights.sql): after the migrations, then after a restore that lost the rights.
import type { Client } from "pg";
import { openDisposable } from "./disposable";

const roles = ["bta_api", "bta_engine"] as const;
type Role = (typeof roles)[number];

// Every table, and every right each role has on it. A new table fails until it is here.
const rights: Record<string, Record<Role, string>> = {
  _prisma_migrations: { bta_api: "", bta_engine: "" },
  leagues: { bta_api: "SELECT", bta_engine: "SELECT" },
  committees: { bta_api: "SELECT", bta_engine: "SELECT" },
  clubs: { bta_api: "SELECT", bta_engine: "SELECT" },
  seasons: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  championships: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  pools: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  teams: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  players: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  // Which columns: players.spec.ts.
  registrations: { bta_api: "SELECT (columns)", bta_engine: "SELECT INSERT" },
  // Which columns: matches.spec.ts.
  matches: { bta_api: "SELECT", bta_engine: "SELECT INSERT UPDATE (columns)" },
  // Which columns, for both: live.spec.ts.
  live_matches: {
    bta_api: "SELECT (columns)",
    bta_engine: "SELECT INSERT UPDATE (columns) DELETE",
  },
  live_plays: { bta_api: "SELECT", bta_engine: "SELECT INSERT (columns)" },
  match_plays: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
  player_match_statistics: { bta_api: "SELECT", bta_engine: "SELECT INSERT" },
};

/** The rights PostgreSQL would accept on each table, those of a single column included. */
async function effectiveRights(client: Client) {
  const { rows } = await client.query<{
    table: string;
    role: Role;
    rights: string;
  }>(
    `SELECT relname AS table, role, concat_ws(' ', VARIADIC array(
       SELECT name || CASE WHEN has_table_privilege(role, c.oid, name) THEN '' ELSE ' (columns)' END
       FROM unnest('{SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN}'::text[]) AS name
       WHERE has_table_privilege(role, c.oid, name)
          OR CASE WHEN name IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                  THEN has_any_column_privilege(role, c.oid, name) END)) AS rights
     FROM pg_class c, unnest($1::text[]) AS role
     WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm')`,
    [roles],
  );
  const found: Record<string, Partial<Record<Role, string>>> = {};
  for (const { table, role, rights } of rows) {
    found[table] = { ...found[table], [role]: rights };
  }
  return found;
}

const refusedToBoth = [
  "INSERT INTO leagues VALUES (99, 'ZZZ', 'Nowhere', 'Nowhere')",
  "UPDATE committees SET name = name",
  "UPDATE clubs SET name = name",
  "DELETE FROM clubs",
  "TRUNCATE clubs",
  "CREATE TABLE halls (id integer)",
  "CREATE TEMPORARY TABLE halls (id integer)",
  "ALTER TABLE clubs ADD COLUMN hall text",
  "DROP TABLE clubs",
  "SELECT * FROM _prisma_migrations",
];

describe("the rights of the two programs", () => {
  let database: Awaited<ReturnType<typeof openDisposable>>;
  const programs = {} as Record<Role, Client>;
  beforeAll(async () => {
    database = await openDisposable("rights");
    for (const role of roles) programs[role] = await database.connectAs(role);
  }, 60_000);
  afterAll(async () => {
    for (const role of roles) await programs[role].end();
    await database.close();
  });

  describe.each(["after the migrations", "after a restore"])("%s", (moment) => {
    beforeAll(async () => {
      if (moment === "after the migrations") return;
      // No right that was given, and some that never were.
      await database.client.query(`
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM bta_api, bta_engine;
        GRANT ALL ON clubs TO bta_api;
        GRANT UPDATE (name) ON leagues TO bta_engine;
        GRANT SELECT ON _prisma_migrations TO PUBLIC;
        GRANT CREATE ON SCHEMA public TO PUBLIC;
        GRANT TEMPORARY ON DATABASE rights_test TO PUBLIC;`);
      expect(await effectiveRights(database.client)).not.toEqual(rights);
      database.migrate();
    }, 60_000);

    it("gives each role its rights, table by table, and no other", async () => {
      expect(await effectiveRights(database.client)).toEqual(rights);
    });

    it.each(roles)("lets %s read the clubs", async (role) => {
      const { rows } = await programs[role].query(
        "SELECT count(*)::int AS clubs FROM clubs JOIN committees ON committees.id = committee_id JOIN leagues ON leagues.id = league_id",
      );
      expect(rows).toEqual([{ clubs: 3753 }]);
    });

    it.each(
      roles.flatMap((role) =>
        refusedToBoth.map((statement) => [role, statement] as const),
      ),
    )("refuses to %s: %s", async (role, statement) => {
      await expect(programs[role].query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    });
  });

  it("closes to both a table the file does not name", async () => {
    await database.client.query(
      "CREATE TABLE notes (match_id integer); GRANT SELECT ON notes TO PUBLIC",
    );
    database.migrate();
    for (const role of roles) {
      await expect(
        programs[role].query("SELECT * FROM notes"),
      ).rejects.toMatchObject({ code: "42501" });
    }
  }, 60_000);
});
