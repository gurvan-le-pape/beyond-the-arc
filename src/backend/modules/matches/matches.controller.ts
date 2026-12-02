// src/backend/modules/matches/matches.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiBadQuery,
  ApiEnvelope,
  ApiEnvelopePage,
  ApiIdParam,
  ApiNotFound,
} from "@common/decorators";
import { PaginatedResponseDto } from "@common/dto";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { Controller, Get, Param, Query, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { GetMatchesQueryDto } from "./dto/matches.query.dto";
import {
  MatchDetailResponseDto,
  MatchPlayerStatsResponseDto,
  MatchResponseDto,
} from "./dto/matches.response.dto";
import { MatchesService } from "./matches.service";

@ApiTags("matches")
@Controller("matches")
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get all matches with filters",
    description:
      "Retrieves a paginated list of matches with optional filtering by level, division, category, gender, and more. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(MatchResponseDto, "List of matches successfully retrieved")
  @ApiBadQuery()
  async getMatches(
    @Query() query: GetMatchesQueryDto,
  ): Promise<PaginatedResponseDto<MatchResponseDto>> {
    return this.matchesService.findMatches(query);
  }

  @Get(":matchId")
  @ApiOperation({
    summary: "Get match by ID",
    description:
      "Retrieves detailed information about a specific match including teams, pool, and events",
  })
  @ApiIdParam("matchId", "Match")
  @ApiEnvelope(MatchDetailResponseDto, "Match successfully retrieved")
  @ApiNotFound("Match")
  async getMatchById(
    @Param("matchId", ParseEntityIdPipe) matchId: number,
  ): Promise<MatchDetailResponseDto> {
    return this.matchesService.findMatchById(matchId);
  }

  @Get(":matchId/player-stats")
  @ApiOperation({
    summary: "Get player stats for a match",
    description:
      "Retrieves all player statistics for a specific match, grouped by team",
  })
  @ApiIdParam("matchId", "Match")
  @ApiEnvelope(
    MatchPlayerStatsResponseDto,
    "Player stats successfully retrieved",
  )
  @ApiNotFound("Match")
  async getPlayerMatchStats(
    @Param("matchId", ParseEntityIdPipe) matchId: number,
  ): Promise<MatchPlayerStatsResponseDto> {
    return this.matchesService.findPlayerMatchStatsByMatchId(matchId);
  }
}
