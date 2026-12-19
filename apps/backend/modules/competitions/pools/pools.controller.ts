// apps/backend/modules/competitions/pools/pools.controller.ts
import { CACHE_TTL } from "@common/constants";
import { ApiEnvelopeList, ApiIdParam } from "@common/decorators";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { MatchResponseDto } from "@modules/matches/dto/matches.response.dto";
import { matchesCacheTtl } from "@modules/matches/live-cache-ttl";
import { MatchesService } from "@modules/matches/matches.service";
import { Controller, Get, Param, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import {
  RecentPoolResponseDto,
  StandingRowDto,
} from "./dto/pools.response.dto";
import { PoolsService } from "./pools.service";

/**
 * Every `/pools` route: the pools of the latest round, and one pool's
 * standings and matches. A championship's own pools come with it, from
 * GET /championships/:id. A pool's matches are a matches query, so that
 * handler calls the matches service.
 */
@ApiTags("pools")
@Controller("pools")
export class PoolsController {
  constructor(
    private readonly poolsService: PoolsService,
    private readonly matchesService: MatchesService,
  ) {}

  /**
   * Retrieve the pools of the most recent round, being played or played.
   *
   * Short caching: the answer moves whenever a new round tips off.
   *
   * @returns Up to 10 pools with the matchday they played, most prominent first
   */
  @Get("recent")
  @UseInterceptors(CacheInterceptor(CACHE_TTL.DYNAMIC_DATA))
  @ApiOperation({
    summary: "Get pools that played the most recent round",
    description:
      "Retrieves up to 10 pools with a live or completed match at the latest tip-off instant of any such match, ordered by level (national, regional, departmental), then category (Seniors, then U21 down to U11), then division, then pool ID. While a round is being played, it is that round. Returns an empty array before any match tips off. Results are cached for 1 minute.",
  })
  @ApiEnvelopeList(
    RecentPoolResponseDto,
    "List of recent pools successfully retrieved (may be empty)",
  )
  async getRecentPools(): Promise<RecentPoolResponseDto[]> {
    return this.poolsService.findRecentPools();
  }

  @Get(":id/standings")
  @UseInterceptors(CacheInterceptor(CACHE_TTL.DYNAMIC_DATA))
  @ApiOperation({
    summary: "Get a pool's standings",
    description:
      "Retrieves one row per team of a pool, sorted by points and point difference. An unknown pool returns an empty list. Results are cached for 1 minute.",
  })
  @ApiIdParam("id", "Pool")
  @ApiEnvelopeList(StandingRowDto, "Standings successfully retrieved")
  async getStandings(
    @Param("id", ParseEntityIdPipe) poolId: number,
  ): Promise<StandingRowDto[]> {
    return this.poolsService.findStandings(poolId);
  }

  @Get(":id/matches")
  @UseInterceptors(CacheInterceptor(matchesCacheTtl))
  @ApiOperation({
    summary: "Get a pool's matches",
    description:
      "Retrieves all matches of a pool without pagination, ordered by date ascending. A live match has its score so far. An unknown pool returns an empty list. Results are cached for 60 seconds, or 5 seconds when they hold a live match.",
  })
  @ApiIdParam("id", "Pool")
  // No 404 is documented because none is sent: this is a list endpoint, so an
  // unknown pool id returns 200 with an empty array, the same as a pool that
  // exists and has no matches. The paginated, filterable list stays
  // GET /matches?poolId=.
  @ApiEnvelopeList(MatchResponseDto, "Matches successfully retrieved")
  async getMatchesByPoolId(
    @Param("id", ParseEntityIdPipe) poolId: number,
  ): Promise<MatchResponseDto[]> {
    return this.matchesService.findMatchesByPoolId(poolId);
  }
}
