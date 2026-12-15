// apps/frontend/features/players/hooks/usePlayersFilterState.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePlayersFilterState } from "./usePlayersFilterState";

/** What `set` accepts: any subset of the filters. */
type FilterPatch = Parameters<
  ReturnType<typeof usePlayersFilterState>["set"]
>[0];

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

/** Every players filter set at once, as a shared link can carry them. */
const EVERY_FILTER =
  "?q=ma&club=3&category=U13&gender=female&number=23&teamNumber=2&level=regional&committee=1&league=2";

const ALL_SET = {
  q: "ma",
  club: 3,
  category: "U13",
  gender: "female",
  number: 23,
  teamNumber: 2,
  level: "regional",
  committee: 1,
  league: 2,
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
  const { result } = renderHook(() => usePlayersFilterState());
  act(() => result.current.set(patch));
  return result.current.filters;
}

describe("the players list's filters", () => {
  it.each([["committee"], ["league"]] as const)(
    "a new %s clears the jersey and team numbers",
    (scope) => {
      expect(filtersAfter({ [scope]: 7 })).toEqual({
        ...ALL_SET,
        [scope]: 7,
        number: undefined,
        teamNumber: undefined,
      });
    },
  );

  it("a new level clears the organiser and both numbers", () => {
    expect(filtersAfter({ level: "departmental" })).toEqual({
      q: "ma",
      club: 3,
      category: "U13",
      gender: "female",
      level: "departmental",
    });
  });

  it.each([
    ["search", "q", "dupont"],
    ["club", "club", 4],
    ["category", "category", "U15"],
    ["gender", "gender", "male"],
  ] as const)("a new %s keeps every other filter", (_label, key, value) => {
    expect(filtersAfter({ [key]: value })).toEqual({
      ...ALL_SET,
      [key]: value,
    });
  });
});
