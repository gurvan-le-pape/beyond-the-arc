// apps/frontend/features/organizations/clubs/components/list/club-directory/useClubsFilterState.spec.tsx
import { act, renderHook } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useClubsFilterState } from "./useClubsFilterState";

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

beforeEach(() => {
  vi.spyOn(globalThis.history, "replaceState").mockImplementation((...args) => {
    replaceState(...args);
    globalThis.dispatchEvent(new Event(URL_CHANGE));
  });
});

function renderFilters() {
  act(() =>
    globalThis.history.replaceState(
      null,
      "",
      "/organizations/clubs?q=asvel&league=2&committee=10",
    ),
  );
  return renderHook(() => useClubsFilterState()).result;
}

describe("the clubs directory's filters", () => {
  it("a new league drops the previous league's committee, keeping the search", () => {
    const result = renderFilters();

    act(() => result.current.set({ league: 3 }));

    expect(result.current.filters).toEqual({ q: "asvel", league: 3 });
  });

  it("a new search keeps the league and committee", () => {
    const result = renderFilters();

    act(() => result.current.set({ q: "lyon" }));

    expect(result.current.filters).toEqual({
      q: "lyon",
      league: 2,
      committee: 10,
    });
  });
});
