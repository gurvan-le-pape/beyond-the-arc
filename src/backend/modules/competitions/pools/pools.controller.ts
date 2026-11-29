// src/backend/modules/competitions/pools/pools.controller.ts
import { CACHE_TTL } from "@common/constants";
import { ApiEnvelopeList } from "@common/decorators";
import { ApiErrorResponseDto } from "@common/dto";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { MatchResponseDto } from "@modules/matches/dto/matches.response.dto";
import { MatchesService } from "@modules/matches/matches.service";
import {
  Controller,
  Get,
  HttpStatus,
  Param,
  UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";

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
   * Retrieve the pools that played the most recent completed round.
   *
   * Short caching: the answer moves whenever the scheduler
   * completes a new round.
   *
   * @returns Up to 10 pools with the matchday they played, most prominent first
   */
  @Get("recent")
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.DYNAMIC_DATA }))
  @ApiOperation({
    summary: "Get pools that played the most recent round",
    description:
      "Retrieves up to 10 pools with a completed match at the latest tip-off instant, ordered by level (national, regional, departmental), then category (Seniors, then U21 down to U11), then division, then pool ID. Returns an empty array before any match is completed. Results are cached for 1 minute.",
  })
  @ApiEnvelopeList(
    RecentPoolResponseDto,
    "List of recent pools successfully retrieved (may be empty)",
  )
  async getRecentPools(): Promise<RecentPoolResponseDto[]> {
    return this.poolsService.findRecentPools();
  }

  @Get(":poolId/standings")
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get a pool's standings",
    description:
      "Retrieves one row per team of a pool, sorted by points and point difference. An unknown pool returns an empty list. Results are cached for 5 minutes.",
  })
  @ApiParam({
    name: "poolId",
    description: "Pool ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelopeList(StandingRowDto, "Standings successfully retrieved")
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getStandings(
    @Param("poolId", ParseEntityIdPipe) poolId: number,
  ): Promise<StandingRowDto[]> {
    return this.poolsService.findStandings(poolId);
  }

  @Get(":poolId/matches")
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get a pool's matches",
    description:
      "Retrieves all matches of a pool without pagination, ordered by date ascending. An unknown pool returns an empty list.",
  })
  @ApiParam({
    name: "poolId",
    description: "Pool ID",
    type: Number,
    example: 1,
  })
  // No 404 is documented because none is sent: this is a list endpoint, so an
  // unknown pool id returns 200 with an empty array, the same as a pool that
  // exists and has no matches. The paginated, filterable list stays
  // GET /matches?poolId=.
  @ApiEnvelopeList(MatchResponseDto, "Matches successfully retrieved")
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getMatchesByPoolId(
    @Param("poolId", ParseEntityIdPipe) poolId: number,
  ): Promise<MatchResponseDto[]> {
    return this.matchesService.findMatchesByPoolId(poolId);
  }
}
