// apps/frontend/features/site/home/components/latest-round/index.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Championship } from "@/features/competitions/championships/types/Championship";
import type { RecentPool } from "@/features/competitions/pools/types/RecentPool";
import type { LiveStandingRow } from "@/features/competitions/standings/types/LiveStandingRow";
import type { StandingRow } from "@/features/competitions/standings/types/StandingRow";
import type { Match } from "@/features/matches/types/Match";
import { MatchStatus } from "@/shared/constants/matchStatuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { LatestRound } from "./index";

const CHAMPIONSHIP = {
  id: 238,
  seasonYear: "2026-2027",
  level: "regional",
  category: "Seniors",
  gender: "male",
  division: 1,
  leagueId: 1,
  leagueName: "Bretagne",
  committeeId: null,
  committeeName: null,
  pools: [],
} as unknown as Championship;

const POOL = {
  id: 665,
  letter: "A",
  championshipId: 238,
  nbMatchdays: 18,
  matchday: 4,
  playedAt: "2026-10-17T20:00:00Z",
} as unknown as RecentPool;

const standing = (teamId: number, rank: number) =>
  ({
    teamId,
    rank,
    teamNumber: 1,
    clubName: `Club ${teamId}`,
    points: 10 - rank,
    gamesPlayed: 4,
    gamesWon: 3,
    gamesLost: 1,
    gamesForfeited: 0,
    pointsFor: 300,
    pointsAgainst: 280,
    pointDifference: 20,
    form: [],
  }) as StandingRow;

/** The table as it stands with nobody playing: the official one. */
const asItStands = (rows: StandingRow[]): LiveStandingRow[] =>
  rows.map((row) => ({ ...row, officialRank: row.rank, isPlaying: false }));

function match(id: number, matchday: number, status: MatchStatus): Match {
  const isPlayed =
    status === MatchStatus.COMPLETED || status === MatchStatus.LIVE;
  return {
    id,
    matchday,
    status,
    startsAt: "2026-10-17T18:00:00Z",
    homeTeam: { id: 1, number: 1, club: { id: 10, name: "Home Club" } },
    awayTeam: { id: 2, number: 1, club: { id: 20, name: "Away Club" } },
    homeTeamScore: isPlayed ? 80 : null,
    awayTeamScore: isPlayed ? 70 : null,
    forfeit: false,
    overtime: false,
    periodScores: [],
  } as unknown as Match;
}

function shownMatchIds() {
  return screen
    .getAllByRole("link", { name: /View match/ })
    .map((link) => link.getAttribute("href")?.split("/").pop());
}

describe("LatestRound", () => {
  it("shows the matchday's finished matches while the round is simulated, as the latest round", () => {
    const matches = [
      match(1, 4, MatchStatus.COMPLETED),
      match(2, 4, MatchStatus.GENERATING),
      match(3, 4, MatchStatus.SCHEDULED),
      match(4, 4, MatchStatus.FAILED),
      match(5, 4, MatchStatus.COMPLETED),
      match(6, 3, MatchStatus.COMPLETED),
      match(7, 5, MatchStatus.SCHEDULED),
    ];

    renderWithIntl(
      <LatestRound
        championship={CHAMPIONSHIP}
        pool={POOL}
        matches={matches}
        standings={[]}
        liveStandings={[]}
      />,
    );

    expect(shownMatchIds()).toEqual(["1", "5"]);
    expect(screen.getByText(/^Latest round · Matchday 4/)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Every match being played/ }),
    ).not.toBeInTheDocument();
  });

  it("shows the matchday's live matches beside its finished ones, and says it is being played", () => {
    const matches = [
      match(1, 4, MatchStatus.LIVE),
      match(2, 4, MatchStatus.COMPLETED),
      match(3, 4, MatchStatus.SCHEDULED),
      match(4, 3, MatchStatus.COMPLETED),
    ];

    renderWithIntl(
      <LatestRound
        championship={CHAMPIONSHIP}
        pool={POOL}
        matches={matches}
        standings={[]}
        liveStandings={[]}
      />,
    );

    expect(shownMatchIds()).toEqual(["1", "2"]);
    expect(screen.getByText(/^Being played · Matchday 4/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Every match being played/ }),
    ).toHaveAttribute("href", expect.stringMatching(/\/live$/));
    // Only the live one is marked: its score so far reads as a final one.
    expect(screen.getAllByText("Live")).toHaveLength(1);
  });

  it("previews the top five of the pool's standings, linking to the full table", () => {
    const standings = [1, 2, 3, 4, 5, 6, 7].map((id) => standing(id, id));

    renderWithIntl(
      <LatestRound
        championship={CHAMPIONSHIP}
        pool={POOL}
        matches={[]}
        standings={standings}
        liveStandings={asItStands(standings)}
      />,
    );

    expect(screen.getByText("Standings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Club 5/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Club 6/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Full table/ })).toHaveAttribute(
      "href",
      expect.stringContaining("/championships/238?pool=665"),
    );
  });

  it("previews the top five as they stand while the round is played, with the switch", () => {
    const standings = [1, 2, 3, 4, 5, 6, 7].map((id) => standing(id, id));
    // Team 6 leads its match and passes team 5, which trails in its own.
    const live = asItStands(standings).map((row) =>
      row.teamId === 6
        ? { ...row, rank: 5, isPlaying: true }
        : row.teamId === 5
          ? { ...row, rank: 6, isPlaying: true }
          : row,
    );
    live.sort((a, b) => a.rank - b.rank);

    renderWithIntl(
      <LatestRound
        championship={CHAMPIONSHIP}
        pool={POOL}
        matches={[]}
        standings={standings}
        liveStandings={live}
      />,
    );

    expect(screen.getByRole("switch", { name: "As it stands" })).toBeChecked();
    expect(
      screen.getByRole("link", { name: /Club 6\b.*, up from 6th/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Club 5/ })).toBeNull();
    expect(
      screen.getByRole("link", { name: /Full table/ }),
    ).toBeInTheDocument();
  });
});
