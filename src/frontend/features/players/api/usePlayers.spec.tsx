// src/frontend/features/players/api/usePlayers.spec.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { playersService } from "./players.service";
import { playersKeys } from "./playersKeys";
import { usePlayer } from "./usePlayers";

vi.mock("./players.service", () => ({
  playersService: { getById: vi.fn() },
}));

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

describe("usePlayer", () => {
  it("loads the player's detail under its detail key", async () => {
    const detail = { id: 9, name: "Zoe" };
    vi.mocked(playersService.getById).mockResolvedValue(detail as never);
    const client = new QueryClient();

    const { result } = renderHook(() => usePlayer(9), {
      wrapper: wrapper(client),
    });

    await waitFor(() => expect(result.current.data).toEqual(detail));
    expect(playersService.getById).toHaveBeenCalledWith(
      9,
      expect.any(AbortSignal),
    );
    expect(client.getQueryData(playersKeys.detail(9))).toEqual(detail);
  });
});
