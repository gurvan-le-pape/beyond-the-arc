// apps/frontend/features/competitions/standings/api/standings.service.ts
import { request, ServerRevalidate } from "@/shared/api/request";

import type { LiveStandingRow } from "../types/LiveStandingRow";
import type { StandingRow } from "../types/StandingRow";

/**
 * A pool's standings, `/pools/:id/standings`. Rendered on the server
 * only — the pool switch is a `?pool=` navigation, not a query. Failures throw
 * an `ApiError`; see `request`.
 */
export const standingsService = {
  /**
   * Standings for a pool, already ranked by the backend.
   *
   * @example
   * const standings = await standingsService.getByPoolId(1);
   *
   * @param poolId - the pool whose standings to fetch
   * @returns the standings rows, which move as the scheduler plays matches
   */
  getByPoolId(poolId: number): Promise<StandingRow[]> {
    return request(`/pools/${poolId}/standings`, {
      revalidate: ServerRevalidate.LIVE,
    });
  },

  /**
   * A pool's table as it stands: each match being played counted at its
   * current score, which moves every 5 s, so it is kept no longer.
   *
   * @param poolId - the pool whose table to fetch
   * @returns the rows as they stand, each with its official rank and whether its team is playing
   */
  getLiveByPoolId(poolId: number): Promise<LiveStandingRow[]> {
    return request(`/pools/${poolId}/standings/live`, {
      revalidate: ServerRevalidate.SCORES,
    });
  },
};
