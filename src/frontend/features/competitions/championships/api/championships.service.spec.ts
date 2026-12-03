// src/frontend/features/competitions/championships/api/championships.service.spec.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { request } from "@/lib/services/api";
import { CompetitionLevel } from "@/shared/constants/competition-levels";

import { championshipsService } from "./championships.service";

vi.mock("@/lib/services/api", () => ({
  request: vi.fn(),
  ServerRevalidate: { DEFAULT: 3600 },
}));

const requestMock = vi.mocked(request);

describe("championshipsService.getAll", () => {
  beforeEach(() => requestMock.mockReset());

  it("asks for the largest page and returns its championships", async () => {
    const items = [{ id: 1 }, { id: 2 }];
    requestMock.mockResolvedValue({ items, total: 2, page: 1, limit: 100 });

    await expect(
      championshipsService.getAll({
        level: CompetitionLevel.REGIONAL,
        leagueId: 3,
      }),
    ).resolves.toBe(items);
    expect(requestMock).toHaveBeenCalledWith("/championships", {
      params: { level: CompetitionLevel.REGIONAL, leagueId: 3, limit: 100 },
      revalidate: 3600,
      signal: undefined,
    });
  });
});
