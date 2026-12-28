// A database as `migrate` leaves it, made for one test file, which names it, and dropped after it, on
// the server DATABASE_URL names: the local stack's by default, and never one that is not local.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { Client, DatabaseError } from "pg";

const app = join(__dirname, "../..");

/** The server at this address, refused unless it is one scripts/migration.sh accepts too. */
export function localServer(address: string) {
  const url = new URL(address);
  const local = ["localhost", "127.0.0.1", "[::1]", "database"];
  if (!local.includes(url.hostname)) {
    throw new Error("DATABASE_URL is not a local database. Nothing was run.");
  }
  return url;
}
const server = localServer(
  process.env.DATABASE_URL ?? "postgresql://postgres@localhost:5432/postgres",
);

const address = (database: string, role = server.username) => {
  const url = new URL(server);
  url.username = role;
  url.pathname = database;
  url.search = "";
  return url.href;
};

async function onServer(statement: string) {
  const client = new Client({ connectionString: address("postgres") });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

export async function openDisposable(name: string) {
  const database = `${name}_test`;
  const drop = () =>
    onServer(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  // What a run stopped halfway left behind.
  await drop();
  await onServer(`CREATE DATABASE ${database}`);
  const client = new Client({ connectionString: address(database) });
  const migrate = () =>
    execFileSync(join(app, "prisma/deploy.sh"), {
      cwd: app,
      env: {
        ...process.env,
        DATABASE_URL: address(database),
        CHECKPOINT_DISABLE: "1",
      },
      stdio: "pipe",
    });
  try {
    migrate();
    await client.connect();
  } catch (error) {
    await drop();
    throw error;
  }
  return {
    client,
    /** What the `migrate` image does, once more. */
    migrate,
    /** A connection as one of the two programs, to close before the database. */
    connectAs: async (role: "bta_api" | "bta_engine") => {
      const program = new Client({
        connectionString: address(database, role),
      });
      await program.connect();
      return program;
    },
    close: async () => {
      await client.end();
      await drop();
    },
  };
}

export type Row = Record<string, string | number | null>;

export const insert = (client: Client, table: string, row: Row) =>
  client.query(
    `INSERT INTO ${table} (${Object.keys(row).join(", ")})
     VALUES (${Object.keys(row)
       .map((_, index) => `$${String(index + 1)}`)
       .join(", ")})`,
    Object.values(row),
  );

/** The name of the rule that refused the row, or undefined if the row went in. */
export async function refusal(client: Client, table: string, row: Row) {
  try {
    await insert(client, table, row);
  } catch (error) {
    if (error instanceof DatabaseError && error.constraint) {
      return error.constraint;
    }
    throw error;
  }
  return undefined;
}

/** Every named rule of these tables, primary keys and required columns apart. */
export async function rulesOf(client: Client, tables: string[]) {
  const { rows } = await client.query<{ name: string }>(
    `SELECT conname AS name FROM pg_constraint
     WHERE contype IN ('c', 'u', 'f', 'x') AND conrelid = ANY ($1::regclass[])`,
    [tables],
  );
  return rows.map(({ name }) => name);
}

/** The columns of these tables that accept an empty value. */
export async function optionalColumns(client: Client, tables: string[]) {
  const { rows } = await client.query<{ name: string }>(
    `SELECT attrelid::regclass || '.' || attname AS name FROM pg_attribute
     WHERE attrelid = ANY ($1::regclass[]) AND attnum > 0 AND NOT attisdropped
       AND NOT attnotnull`,
    [tables],
  );
  return rows.map(({ name }) => name);
}

/** What `work` does is undone after it. */
export async function undone(by: Client, work: () => Promise<unknown>) {
  await by.query("BEGIN");
  try {
    await work();
  } finally {
    await by.query("ROLLBACK");
  }
}
