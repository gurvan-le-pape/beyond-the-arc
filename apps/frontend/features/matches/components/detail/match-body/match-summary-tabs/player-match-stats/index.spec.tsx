// apps/frontend/features/matches/components/detail/match-body/match-summary-tabs/player-match-stats/index.spec.tsx
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type {
  MatchTeam,
  MatchTeamWithStats,
} from "@/features/matches/types/MatchTeam";
import { renderWithIntl } from "@/testing/renderWithIntl";
import { take } from "@/testing/take";

import { PlayerMatchStats } from "./index";

/**
 * A team's box score and its shot charts, as a visitor reads and opens them:
 * the real columns, table and dialog. The data arrives as props, so nothing
 * but the browser's ResizeObserver is faked.
 */

const ANA = 1;
const BO = 2;

const STATS = {
  points: 14,
  rebounds: { total: 6, offensive: 2, defensive: 4 },
  assists: 3,
  steals: 1,
  blocks: 0,
  fouls: 2,
  threePointsMade: 1,
  threePointsAttempted: 3,
  twoPointsIntMade: 4,
  twoPointsIntAttempted: 7,
  twoPointsExtMade: 0,
  twoPointsExtAttempted: 1,
  freeThrowsMade: 3,
  freeThrowsAttempted: 4,
  turnovers: 2,
  playtimeSeconds: 1530,
};

/** Bo is listed first, as the API may send them; Ana wears the lower number. */
const TEAM = {
  teamId: 10,
  teamName: "Home Club",
  score: 80,
  players: [
    {
      player: { id: BO, name: "Bo", number: 5, position: "C" },
      stats: { ...STATS, points: 2 },
    },
    {
      player: { id: ANA, name: "Ana", number: 4, position: "PG" },
      stats: STATS,
    },
  ],
} as unknown as MatchTeamWithStats;

const OPPONENT = {
  teamId: 20,
  teamName: "Away Club",
  score: 70,
} as MatchTeam;

const PLAYER_SHOTS = {
  [ANA]: [
    { x: 1, y: 1, made: true },
    { x: 7, y: 6, made: false },
  ],
};

function renderStats(isHomeTeam = true) {
  renderWithIntl(
    <PlayerMatchStats
      team={TEAM}
      isHomeTeam={isHomeTeam}
      opponent={OPPONENT}
      playerShots={PLAYER_SHOTS}
    />,
  );
}

/** The table's body rows, top to bottom. */
const bodyRows = () => screen.getAllByRole("row").slice(1);

async function openChartOf(name: string) {
  const user = userEvent.setup();
  const row = bodyRows().find((r) => within(r).queryByText(name));
  if (!row) throw new Error(`no row for ${name}`);
  await user.click(within(row).getByRole("button", { name: "See shot chart" }));
  return screen.findByRole("dialog");
}

describe("PlayerMatchStats", () => {
  beforeAll(() => {
    // jsdom has no ResizeObserver; the court measures itself with one, and
    // draws nothing until it has a width.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly report: (entries: unknown[]) => void) {}
        observe() {
          this.report([{ contentRect: { width: 400 } }]);
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("lists the players by jersey number, with their stat line", () => {
    renderStats();

    const [first, second] = take(bodyRows(), 2);
    expect(within(first).getByRole("link", { name: "Ana" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/players/${ANA}`),
    );
    expect(within(first).getByText("6 (2|4)")).toBeInTheDocument();
    expect(within(first).getByText("1/3")).toBeInTheDocument();
    expect(within(second).getByText("Bo")).toBeInTheDocument();
  });

  it("opens the shot chart of the row's player, with their own shots", async () => {
    renderStats();

    const dialog = await openChartOf("Ana");

    expect(dialog).toHaveAccessibleName(/Ana/);
    expect(
      await within(dialog).findByText(/2 shots, 1 made and 1 missed/),
    ).toBeInTheDocument();
  });

  it("gives a player who took no shot an empty chart", async () => {
    renderStats();

    const dialog = await openChartOf("Bo");

    expect(dialog).toHaveAccessibleName(/Bo/);
    expect(
      await within(dialog).findByText("0 shots recorded."),
    ).toBeInTheDocument();
  });

  it("heads the chart with the match, home side first", async () => {
    renderStats(false);

    const dialog = await openChartOf("Ana");
    const text = dialog.textContent ?? "";

    expect(text.indexOf("Away Club")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Away Club")).toBeLessThan(text.indexOf("Home Club"));
  });
});
