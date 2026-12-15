// apps/frontend/features/teams/hooks/useTeamsFilterState.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTeamsFilterState } from "./useTeamsFilterState";

/** What `set` accepts: any subset of the filters. */
type FilterPatch = Parameters<ReturnType<typeof useTeamsFilterState>["set"]>[0];

// Next keeps `useSearchParams` in step with `history.replaceState` by patching
// it. The same arrangement here: replaceState announces the change, and the
// hook re-reads `location.search`, so a change round-trips through the URL.
const URL_CHANGE = "test:urlchange";

vi.mock("next/navigation", () => ({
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

/** Every teams filter set at once, as a shared link can carry them. */
const EVERY_FILTER =
  "?club=3&number=2&category=U13&gender=female&level=regional&committee=1&league=2&division=4&pool=9";

const ALL_SET = {
  club: 3,
  number: 2,
  category: "U13",
  gender: "female",
  level: "regional",
  committee: 1,
  league: 2,
  division: 4,
  pool: 9,
};

beforeEach(() => {
  vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    globalThis.dispatchEvent(new Event(URL_CHANGE));
  });
});

function filtersAfter(patch: FilterPatch) {
  act(() =>
    globalThis.history.replaceState(null, "", `/search${EVERY_FILTER}`),
  );
  const { result } = renderHook(() => useTeamsFilterState());
  act(() => result.current.set(patch));
  return result.current.filters;
}

describe("the teams list's filters", () => {
  it.each([["committee"], ["league"]] as const)(
    "a new %s clears the team number and the division, and so the pool",
    (scope) => {
      expect(filtersAfter({ [scope]: 7 })).toEqual({
        ...ALL_SET,
        [scope]: 7,
        number: undefined,
        division: undefined,
        pool: undefined,
      });
    },
  );

  it("a new division clears the pool", () => {
    expect(filtersAfter({ division: 5 })).toEqual({
      ...ALL_SET,
      division: 5,
      pool: undefined,
    });
  });

  it.each([
    ["category", "U15"],
    ["gender", "male"],
  ] as const)(
    "a new %s clears the pool but keeps the division",
    (key, value) => {
      expect(filtersAfter({ [key]: value })).toEqual({
        ...ALL_SET,
        [key]: value,
        pool: undefined,
      });
    },
  );

  it("a new level clears the organiser and everything under it", () => {
    expect(filtersAfter({ level: "departmental" })).toEqual({
      club: 3,
      category: "U13",
      gender: "female",
      level: "departmental",
    });
  });
});
