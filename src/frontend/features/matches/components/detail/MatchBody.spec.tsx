// src/frontend/features/matches/components/detail/MatchBody.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MatchDetail } from "@/features/matches/types/MatchDetail";
import type { MatchTeamWithStats } from "@/features/matches/types/MatchTeam";
import { MatchStatus } from "@/shared/constants/match-statuses";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { MatchBody } from "./MatchBody";

const HOME = {
  teamId: 1,
  teamName: "Home Club",
  score: 20,
} as MatchTeamWithStats;
const AWAY = {
  teamId: 2,
  teamName: "Away Club",
  score: 0,
} as MatchTeamWithStats;

function renderBody(match: Partial<MatchDetail>) {
  renderWithIntl(
    <MatchBody
      match={
        {
          forfeit: false,
          startsAt: "2026-12-05T18:00:00Z",
          ...match,
        } as MatchDetail
      }
      homeTeam={HOME}
      awayTeam={AWAY}
    />,
  );
}

describe("MatchBody", () => {
  it("explains a forfeit with the recorded score", () => {
    renderBody({ forfeit: true, status: MatchStatus.COMPLETED });

    expect(screen.getByRole("heading", { name: "Forfeit" })).toBeVisible();
    expect(screen.getByText(/Away Club forfeited/)).toHaveTextContent(
      "recorded 20–0 for Home Club",
    );
  });

  it("says a failed match has no result", () => {
    renderBody({ status: MatchStatus.FAILED });

    expect(
      screen.getByRole("heading", { name: "Result unavailable" }),
    ).toBeVisible();
  });

  it("says when an upcoming match tips off", () => {
    renderBody({ status: MatchStatus.SCHEDULED });

    expect(
      screen.getByRole("heading", { name: "Upcoming match" }),
    ).toBeVisible();
    expect(screen.getByText(/^Tip-off on/)).toBeVisible();
  });
});
