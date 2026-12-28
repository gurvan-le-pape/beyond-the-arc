// The smallest league a match can be in: a season, a championship, two pools and four teams.
import type { Client } from "pg";
import { insert } from "./disposable";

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
// Teams 1, 2 and 3 are in pool 1, team 4 in pool 2.
const poolOfTeam = { 1: 1, 2: 1, 3: 1, 4: 2 };

/** A fixture of that league, team 1 receiving team 2. */
export const match = {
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

export async function insertLeague(client: Client) {
  await insert(client, "seasons", season);
  await insert(client, "championships", championship);
  for (const [id, letter] of [
    [1, "A"],
    [2, "B"],
  ] as const) {
    await insert(client, "pools", { ...kind, id, championship_id: 1, letter });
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
}

/** Players 1 to `count`. */
export async function insertPlayers(client: Client, count: number) {
  for (let id = 1; id <= count; id += 1) {
    await insert(client, "players", {
      id,
      name: `Player ${String(id)}`,
      gender: "female",
      birth_date: "2013-04-02",
      position: "PG",
    });
  }
}
