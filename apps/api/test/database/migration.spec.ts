// scripts/migration.sh on migrations planted in a copy of the folders it reads. It needs a
// local PostgreSQL: DATABASE_URL, or the local stack's.
import { execFile } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const app = join(__dirname, "../..");
const good = `SET lock_timeout = '5s';
BEGIN;
CREATE TABLE halls (
  id integer PRIMARY KEY,
  seats smallint NOT NULL,
  pairs smallint NOT NULL GENERATED ALWAYS AS (seats / 2) STORED,
  CONSTRAINT halls_seats_positive CHECK (seats > 0)
);
CREATE INDEX halls_seats ON halls (seats) WHERE seats > 100;
COMMIT;
`;
const root = mkdtempSync(join(tmpdir(), "migration-"));
afterAll(() => {
  rmSync(root, { recursive: true });
});

/** A copy of the repository's folders, holding this one migration. */
function plant(name: string, sql: string) {
  const copy = join(root, name);
  const api = join(copy, "apps/api");
  mkdirSync(join(api, "prisma/migrations/20270101000000_halls"), {
    recursive: true,
  });
  cpSync(join(app, "../../scripts/migration.sh"), join(copy, "scripts/run.sh"));
  for (const file of [
    "package.json",
    ".squawk.toml",
    "prisma.config.ts",
    "prisma/migrations/migration_lock.toml",
  ]) {
    cpSync(join(app, file), join(api, file));
  }
  symlinkSync(join(app, "node_modules"), join(api, "node_modules"));
  writeFileSync(
    join(api, "prisma/migrations/20270101000000_halls/migration.sql"),
    sql,
  );
  // No model, whatever the real one holds by now.
  const [header] = readFileSync(
    join(app, "prisma/schema.prisma"),
    "utf8",
  ).split(/^(?=model )/m);
  writeFileSync(join(api, "prisma/schema.prisma"), header ?? "");
  return copy;
}

const run = (copy: string, ...args: string[]) =>
  new Promise<{ status: unknown; output: string }>((resolve) => {
    execFile(join(copy, "scripts/run.sh"), args, (error, stdout, stderr) => {
      resolve({ status: error ? error.code : 0, output: stdout + stderr });
    });
  });

describe("scripts/migration.sh", () => {
  it.concurrent(
    "refuses a stale schema file",
    async () => {
      const { status, output } = await run(plant("stale", good), "--check");
      expect(output).toContain("+model halls {");
      expect(status).toBe(1);
    },
    60_000,
  );

  it.concurrent(
    "refuses a model that no migration makes",
    async () => {
      const copy = plant("ghost", good);
      const api = join(copy, "apps/api/prisma");
      rmSync(join(api, "migrations/20270101000000_halls"), { recursive: true });
      expect(await run(copy, "--check")).toMatchObject({ status: 0 });
      appendFileSync(join(api, "schema.prisma"), "model ghosts {}\n");
      expect(await run(copy, "--check")).toMatchObject({ status: 1 });
    },
    60_000,
  );

  it.concurrent(
    "makes a migration to write, and refuses two names",
    async () => {
      const copy = plant("named", good);
      expect(await run(copy, "add", "clubs")).toMatchObject({ status: 2 });
      const { output } = await run(copy, "add_clubs");
      const [file] =
        /apps\/api\S+_add_clubs\/migration\.sql/.exec(output) ?? [];
      expect(readFileSync(join(copy, file ?? ""), "utf8")).toContain("BEGIN;");
    },
    60_000,
  );

  it.concurrent(
    "writes the schema file, and refuses it once edited",
    async () => {
      const copy = plant("written", good);
      expect(await run(copy)).toMatchObject({ status: 0 });
      const schema = join(copy, "apps/api/prisma/schema.prisma");
      const written = readFileSync(schema, "utf8");
      expect(written).toContain('dbgenerated("(seats / 2)")');
      expect(await run(copy, "--check")).toMatchObject({ status: 0 });

      writeFileSync(schema, written.replace(/^.*pairs.*\n/m, ""));
      expect(await run(copy, "--check")).toMatchObject({ status: 1 });
    },
    60_000,
  );

  it.concurrent.each([
    [
      "a CHECK without a name",
      good.replace("CONSTRAINT halls_seats_positive ", ""),
      "name each CHECK after its rule, not halls.halls_seats_check",
    ],
    [
      "an operation that locks a table in use",
      `${good}CREATE INDEX halls_pairs ON halls (pairs);\n`,
      "require-concurrent-index-creation",
    ],
    [
      "SQL that PostgreSQL refuses",
      good.replace("(seats) WHERE", "(chairs) WHERE"),
      "PostgreSQL's log names the statement at fault",
    ],
  ])(
    "refuses %s",
    async (name, sql, reason) => {
      const { status, output } = await run(plant(name, sql));
      expect(output).toContain(reason);
      expect(status).toBe(1);
    },
    60_000,
  );
});
