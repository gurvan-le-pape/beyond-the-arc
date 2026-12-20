// apps/frontend/features/organizations/components/detail/OrganizationHeader.spec.tsx
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ClubHeader } from "@/features/organizations/clubs/components/detail/ClubHeader";
import type { ClubDetailed } from "@/features/organizations/clubs/types/ClubDetailed";
import type { ClubTeamStanding } from "@/features/organizations/clubs/types/ClubTeamStanding";
import { CommitteeHeader } from "@/features/organizations/committees/components/detail/CommitteeHeader";
import type { CommitteeDetail } from "@/features/organizations/committees/types/Committee";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { OrganizationHeader } from "./OrganizationHeader";

/**
 * The line under the heading, as read: its text with spaces collapsed, and
 * the dots between its parts.
 *
 * @returns the line's text and its separators
 */
function subtitleLine() {
  const line = screen.getByRole("heading").nextElementSibling;
  return {
    text: line?.textContent?.replace(/\s+/g, " ").trim(),
    dots: [...(line?.querySelectorAll("span") ?? [])].filter(
      (span) => span.textContent === "·",
    ),
  };
}

describe("OrganizationHeader", () => {
  it("joins the parts that have text with dots, the parent's link last", () => {
    renderWithIntl(
      <OrganizationHeader
        name="AS Monaco"
        mark={null}
        subtitle={["Monaco", null, "", "98000"]}
        parent={{
          href: "/organizations/committees/4",
          name: "Alpes-Maritimes",
        }}
      />,
    );

    const { text, dots } = subtitleLine();
    expect(text).toBe("Monaco · 98000 · Alpes-Maritimes");
    // The dots are punctuation: a screen reader skips them.
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot).toHaveAttribute("aria-hidden", "true");
    expect(
      screen.getByRole("link", { name: "Alpes-Maritimes" }),
    ).toHaveAttribute("href", "/en/organizations/committees/4");
  });

  it("opens the line with the parent's link when no other part has text", () => {
    renderWithIntl(
      <OrganizationHeader
        name="AS Monaco"
        mark={null}
        subtitle={[null, null]}
        parent={{
          href: "/organizations/committees/4",
          name: "Alpes-Maritimes",
        }}
      />,
    );

    expect(subtitleLine()).toEqual({ text: "Alpes-Maritimes", dots: [] });
  });

  it("has no subtitle line with nothing to put in it", () => {
    renderWithIntl(
      <OrganizationHeader name="AS Monaco" mark={null} subtitle={[null]} />,
    );

    expect(screen.getByRole("heading").nextElementSibling).toBeNull();
  });
});

describe("the club and committee headers", () => {
  it("link a club to its committee", () => {
    const club = {
      id: 9,
      name: "AS MONACO BASKET",
      city: null,
      zipCode: "98000",
      teams: [],
      committee: { id: 4, department: { name: "Alpes-Maritimes" } },
    } as unknown as ClubDetailed;
    renderWithIntl(<ClubHeader club={club} standings={[]} />);

    expect(subtitleLine().text).toBe("98000 · Alpes-Maritimes");
    expect(
      screen.getByRole("link", { name: "Alpes-Maritimes" }),
    ).toHaveAttribute("href", "/en/organizations/committees/4");
  });

  it("add up a club's record from its teams' records as they stand", () => {
    const club = {
      id: 9,
      name: "AS MONACO BASKET",
      city: null,
      zipCode: null,
      teams: [],
      committee: { id: 4, department: { name: "Alpes-Maritimes" } },
    } as unknown as ClubDetailed;
    const record = (
      gamesWon: number,
      gamesLost: number,
      gamesForfeited: number,
    ) => ({ gamesWon, gamesLost, gamesForfeited }) as ClubTeamStanding;
    renderWithIntl(
      <ClubHeader club={club} standings={[record(7, 6, 0), record(2, 9, 1)]} />,
    );

    expect(screen.getByText("9–15–1")).toBeInTheDocument();
  });

  it("link a committee to its league", () => {
    const committee = {
      id: 4,
      name: "ALPES-MARITIMES",
      clubCount: 52,
      department: { name: "Alpes-Maritimes", code: "06" },
      league: { id: 7, region: { name: "Provence-Alpes-Côte d'Azur" } },
    } as unknown as CommitteeDetail;
    renderWithIntl(
      <CommitteeHeader committee={committee} championshipCount={3} />,
    );

    expect(
      screen.getByRole("link", { name: "Provence-Alpes-Côte d'Azur" }),
    ).toHaveAttribute("href", "/en/organizations/leagues/7");
  });
});
