// apps/backend/test/integration/committees.integration.spec.ts
import { CommitteesService } from "@modules/organizations/committees/committees.service";
import type { Client } from "pg";
import { PrismaService } from "prisma/prisma.service";

import { connect, only } from "./harness";

/**
 * A league's committees and a committee's page, through real Prisma: the
 * committees in alphabetical order, the page's clubs (all of its own, in
 * alphabetical order, ties by id) and its FFBB link, read from a club that has
 * a code.
 */
describe("committees", () => {
  let client: Client;
  let prisma: PrismaService;
  let service: CommitteesService;
  let leagueId: number;
  let alpha: number;
  let zeta: number;
  let twins: number[];

  /** Inserts a committee of the fixture league and returns its id. */
  const insertCommittee = async (name: string, departmentCode: string) => {
    const { id } = only(
      await client.query<{ id: number }>(
        `INSERT INTO committees (name, department_code, department_name, league_id)
       VALUES ($1, $2, $1, $3) RETURNING id`,
        [name, departmentCode, leagueId],
      ),
    );
    return id;
  };

  beforeAll(async () => {
    client = await connect();
    prisma = new PrismaService();
    await prisma.onModuleInit();
    service = new CommitteesService(prisma);

    ({ id: leagueId } = only(
      await client.query<{ id: number }>(
        `INSERT INTO leagues (name, region_code, region_name)
       VALUES ('Commfix League', 'CFX', 'Commfix') RETURNING id`,
      ),
    ));
    // Created Z first, so ids do not give the order away.
    zeta = await insertCommittee("Commfix Zeta", "CFZ");
    alpha = await insertCommittee("Commfix Alpha", "CFA");

    // Alpha's first club has no code: the link must come from one that does.
    await client.query(
      `INSERT INTO clubs (name, code, committee_id) VALUES
         ('Zed Club', NULL, $1),
         ('Abc Club', 'CFX0007042', $1),
         ('Other Committee Club', 'CFX0009001', $2)`,
      [alpha, zeta],
    );
    // Two clubs of one name, inserted highest id first: only a tiebreak on
    // id gives them back in id order.
    const { rows } = await client.query<{ id: number }>(
      `SELECT nextval(pg_get_serial_sequence('clubs', 'id'))::int AS id
         FROM generate_series(1, 2)`,
    );
    twins = rows.map((row) => row.id).sort((a, b) => a - b);
    await client.query(
      `INSERT INTO clubs (id, name, committee_id)
       SELECT id, 'Twin Club', $2 FROM unnest($1::int[]) AS id ORDER BY id DESC`,
      [twins, alpha],
    );
  });

  afterAll(async () => {
    await client.query("DELETE FROM clubs WHERE committee_id = ANY($1)", [
      [alpha, zeta],
    ]);
    await client.query("DELETE FROM leagues WHERE id = $1", [leagueId]);
    await prisma.onApplicationShutdown();
    await client.end();
  });

  it("lists a league's committees in alphabetical order", async () => {
    const committees = await service.findCommittees({ leagueId });

    expect(committees.map((committee) => committee.name)).toEqual([
      "Commfix Alpha",
      "Commfix Zeta",
    ]);
  });

  it("lists a committee's own clubs alphabetically, ties by id", async () => {
    const committee = await service.findCommitteeById(alpha);

    expect(committee.clubs.map((club) => club.name)).toEqual([
      "Abc Club",
      "Twin Club",
      "Twin Club",
      "Zed Club",
    ]);
    expect(committee.clubs.slice(1, 3).map((club) => club.id)).toEqual(twins);
  });

  it("lists every club of the committee with the most, unpaginated", async () => {
    const { committee_id: committeeId, clubs } = only(
      await client.query<{ committee_id: number; clubs: number }>(
        `SELECT committee_id, count(*)::int AS clubs FROM clubs
        GROUP BY committee_id ORDER BY count(*) DESC LIMIT 1`,
      ),
    );

    const committee = await service.findCommitteeById(committeeId);

    expect(clubs).toBeGreaterThan(100);
    expect(committee.clubs).toHaveLength(clubs);
  });

  it("links a committee to the FFBB through a club that has a code", async () => {
    const committee = await service.findCommitteeById(alpha);

    expect(committee.ffbbUrl).toBe(
      "https://competitions.ffbb.com/ligues/cfx/comites/0007",
    );
  });
});
