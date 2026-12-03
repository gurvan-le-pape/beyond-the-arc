// src/frontend/features/matches/components/detail/player-match-stats/index.spec.tsx
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { MatchPlayerWithStats } from "@/features/matches/types/MatchPlayerStats";
import type {
  MatchTeam,
  MatchTeamWithStats,
} from "@/features/matches/types/MatchTeam";
import { IconButton } from "@/shared/components/primitives/IconButton";
import type { NamedEntity } from "@/shared/types/NamedEntity";
import type { ShotEvent } from "@/shared/types/ShotEvent";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { PlayerMatchStats } from "./index";

// The table keeps only the shot-chart button, labelled with the player's name,
// so the rows need no stat line.
vi.mock("./usePlayerStatColumns", () => ({
  usePlayerStatColumns: (onSelect: (player: NamedEntity) => void) => [
    {
      key: "shots",
      header: "Shots",
      render: (p: MatchPlayerWithStats) => (
        <IconButton label={p.player.name} onPress={() => onSelect(p.player)}>
          <span />
        </IconButton>
      ),
    },
  ],
}));

// The modal shows what it was given for the open player, not a chart.
vi.mock("@/features/shot-chart/components/variants/ShotModal", () => ({
  ShotModal: ({
    open,
    player,
    getPlayerShots,
  }: {
    open: boolean;
    player: NamedEntity | null;
    getPlayerShots: (id: number) => ShotEvent[];
  }) =>
    open && player ? (
      <p>
        {player.name}: {getPlayerShots(player.id).length} shots
      </p>
    ) : null,
}));

const ANA = 1;
const BO = 2;

const TEAM = {
  teamId: 10,
  teamName: "Home Club",
  score: 80,
  players: [
    { player: { id: ANA, name: "Ana", number: 4 } },
    { player: { id: BO, name: "Bo", number: 5 } },
  ],
} as unknown as MatchTeamWithStats;
const OPPONENT = {
  teamId: 20,
  teamName: "Away Club",
  score: 70,
} as MatchTeam;

function renderStats() {
  renderWithIntl(
    <PlayerMatchStats
      team={TEAM}
      isHomeTeam
      opponent={OPPONENT}
      playerShots={{
        [ANA]: [
          { x: 1, y: 1, made: true },
          { x: 7, y: 6, made: false },
        ],
      }}
    />,
  );
}

describe("PlayerMatchStats", () => {
  it("opens the shot chart with the player's own shots", async () => {
    renderStats();

    await userEvent.click(screen.getByRole("button", { name: "Ana" }));

    expect(screen.getByText("Ana: 2 shots")).toBeInTheDocument();
  });

  it("gives a player who took no shot an empty chart", async () => {
    renderStats();

    await userEvent.click(screen.getByRole("button", { name: "Bo" }));

    expect(screen.getByText("Bo: 0 shots")).toBeInTheDocument();
  });
});
