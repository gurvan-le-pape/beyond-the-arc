// apps/frontend/features/organizations/clubs/components/map/clubs-map/useLiveClubFilter.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/shared/api/request";

import type { ClubBasic } from "../../../types/ClubBasic";
import { useLiveClubFilter } from "./useLiveClubFilter";

vi.mock("@/shared/api/request", async (actual) => ({
  ...(await actual<object>()),
  request: vi.fn(),
}));

const CLUBS = [1, 2, 3].map(
  (id) => ({ id, name: `Club ${id}` }) as unknown as ClubBasic,
);

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useLiveClubFilter(CLUBS), { wrapper });
}

beforeEach(() => {
  vi.mocked(request).mockReset();
  // Club 9 plays but is not on the map: it has no coordinates, say.
  vi.mocked(request).mockResolvedValue({ clubIds: [2, 9] });
});

describe("useLiveClubFilter", () => {
  it("asks which clubs are playing, and shows every club until the switch is on", async () => {
    const { result } = render();

    await waitFor(() =>
      expect(result.current.live.clubIds).toEqual(new Set([2, 9])),
    );
    expect(vi.mocked(request).mock.calls[0]?.[0]).toBe("/clubs/live");
    expect(result.current.liveFilter).toMatchObject({
      isLiveOnly: false,
      liveCount: 2,
    });
    expect(result.current.shownClubs).toBe(CLUBS);
  });

  it("keeps only the clubs playing now once the switch is on, and all of them once it is off", async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.live.clubIds.size).toBe(2));

    act(() => result.current.liveFilter.onChange(true));
    expect(result.current.live.isLiveOnly).toBe(true);
    expect(result.current.shownClubs.map((club) => club.id)).toEqual([2]);

    act(() => result.current.liveFilter.onChange(false));
    expect(result.current.shownClubs).toBe(CLUBS);
  });
});
