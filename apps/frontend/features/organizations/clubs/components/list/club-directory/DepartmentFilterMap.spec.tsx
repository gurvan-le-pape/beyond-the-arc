// apps/frontend/features/organizations/clubs/components/list/club-directory/DepartmentFilterMap.spec.tsx
import { act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Committee } from "@/features/organizations/committees/types/Committee";
import { renderWithIntl } from "@/testing/renderWithIntl";

import { DepartmentFilterMap } from "./DepartmentFilterMap";
import { useClubsFilterState } from "./useClubsFilterState";

/**
 * The clubs directory's department map as a visitor uses it, through the real
 * filter state: only the URL, which Next keeps `useSearchParams` in step
 * with, is faked.
 */

const URL_CHANGE = "test:urlchange";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<object>()),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        (notify) => {
          globalThis.addEventListener(URL_CHANGE, notify);
          return () => globalThis.removeEventListener(URL_CHANGE, notify);
        },
        () => globalThis.location.search,
      ),
    ),
}));

const replaceState = globalThis.history.replaceState.bind(globalThis.history);

/** Ain and Isère in one league, Corse-du-Sud in another. */
const COMMITTEES = [
  {
    id: 10,
    leagueId: 2,
    clubCount: 43,
    department: { code: "01", name: "Ain" },
  },
  {
    id: 11,
    leagueId: 2,
    clubCount: 90,
    department: { code: "38", name: "Isère" },
  },
  {
    id: 20,
    leagueId: 3,
    clubCount: 12,
    department: { code: "2A", name: "Corse-du-Sud" },
  },
] as Committee[];

beforeEach(() => {
  vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    globalThis.dispatchEvent(new Event(URL_CHANGE));
  });
});

function renderMap(query = "") {
  act(() =>
    globalThis.history.replaceState(null, "", `/organizations/clubs${query}`),
  );
  renderWithIntl(<DirectoryMap />);
}

/**
 * A department's link, found by the tooltip its shape carries: the map is
 * hidden from assistive technology, so it has no role or name to query.
 */
function department(name: string) {
  const title = titles().find((text) => text.startsWith(`${name} `));
  const link = [...document.querySelectorAll("a")].find(
    (a) => a.querySelector("title")?.textContent === title,
  );
  if (!link) throw new Error(`no link for ${name}`);
  return link;
}

/** The URL's query parameters, whatever their order. */
function urlFilters() {
  return Object.fromEntries(new URLSearchParams(globalThis.location.search));
}

function titles() {
  return [...document.querySelectorAll("title")].map(
    (title) => title.textContent,
  );
}

const isFaded = (name: string) =>
  department(name).querySelector("g")?.classList.contains("opacity-25");

/** The map wired to the directory's real filter state, as the page wires it. */
function DirectoryMap() {
  const { filters, set } = useClubsFilterState();
  return (
    <DepartmentFilterMap committees={COMMITTEES} filters={filters} set={set} />
  );
}

describe("DepartmentFilterMap", () => {
  it("names each department by its number without leading zeros, with its club count", () => {
    renderMap();

    expect(titles()).toContain("Ain (1), 43 clubs");
  });

  it("lists a clicked department's clubs: its league and committee go in the URL", async () => {
    renderMap();

    await userEvent.setup().click(department("Isère"));

    expect(urlFilters()).toEqual({ league: "2", committee: "11" });
  });

  it("clears the committee on a second click, keeping the league", async () => {
    const user = userEvent.setup();
    renderMap();

    await user.click(department("Isère"));
    await user.click(department("Isère"));

    expect(urlFilters()).toEqual({ league: "2" });
  });

  it("fades the departments outside the selected league, then outside the selected committee", async () => {
    renderMap("?league=2");
    expect([isFaded("Ain"), isFaded("Isère"), isFaded("Corse-du-Sud")]).toEqual(
      [false, false, true],
    );

    await userEvent.setup().click(department("Ain"));
    expect([isFaded("Ain"), isFaded("Isère"), isFaded("Corse-du-Sud")]).toEqual(
      [false, true, true],
    );
  });
});
