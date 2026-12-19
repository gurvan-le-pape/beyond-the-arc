// apps/backend/modules/matches/matches.controller.spec.ts
import { LIVE_MATCH_CACHE_CONTROL, MatchStatus } from "@common/constants";
import type { Response } from "express";

import type { MatchDetailResponseDto } from "./dto/matches.response.dto";
import { MatchesController } from "./matches.controller";
import type { MatchesService } from "./matches.service";

/**
 * Only a live match may be kept by a shared cache: any other is sent without
 * `Cache-Control`, which the edge's rule for the route bypasses. A scheduled
 * match cached at the edge would hide its tip-off; a completed one, its result.
 */
describe("MatchesController.getMatchById", () => {
  const answer = async (status: MatchStatus) => {
    const match = { id: 7, status } as MatchDetailResponseDto;
    const service = {
      findMatchById: jest.fn().mockResolvedValue(match),
    } as unknown as MatchesService;
    const setHeader = jest.fn();
    const body = await new MatchesController(service).getMatchById(7, {
      setHeader,
    } as unknown as Response);
    return { body, match, setHeader };
  };

  it("lets shared caches keep a live match for 5 seconds", async () => {
    const { body, match, setHeader } = await answer(MatchStatus.LIVE);

    expect(body).toBe(match);
    expect(setHeader).toHaveBeenCalledTimes(1);
    expect(setHeader).toHaveBeenCalledWith(
      "Cache-Control",
      LIVE_MATCH_CACHE_CONTROL,
    );
  });

  it.each([
    MatchStatus.SCHEDULED,
    MatchStatus.GENERATING,
    MatchStatus.COMPLETED,
    MatchStatus.FAILED,
  ])("sends a %s match with no Cache-Control", async (status) => {
    const { setHeader } = await answer(status);

    expect(setHeader).not.toHaveBeenCalled();
  });
});
