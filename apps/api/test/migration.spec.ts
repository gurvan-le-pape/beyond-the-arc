import { spawnSync } from "node:child_process";
import { join } from "node:path";

const script = join(__dirname, "../../../scripts/migration.sh");
// --check asks for no change of any file, should an address be let through.
const run = (url: string) =>
  spawnSync(script, ["--check"], {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: url },
  });

describe("make migration", () => {
  it.each([
    "postgresql://bta:secret@database-rw.v1.svc:5432/btadb",
    "postgresql://localhost@db.example.com/btadb",
    "postgresql://localhost.example.com/btadb",
    "postgresql://localhost,db.example.com/btadb",
    "postgresql://localhost:5432/btadb?host=db.example.com",
    "postgresql://localhost:5432/btadb#@db.example.com/btadb",
    "mysql://localhost/btadb",
    "localhost",
  ])("refuses %s", (url) => {
    const { status, stdout, stderr } = run(url);
    expect(stderr).toBe(
      "migration.sh: DATABASE_URL is not the local database. Nothing was run.\n",
    );
    expect(stdout).toBe("");
    expect(status).toBe(2);
  });
});
