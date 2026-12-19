// apps/backend/modules/matches/matches.controller.ts
import {
  CACHE_TTL,
  LIVE_MATCH_CACHE_CONTROL,
  MatchStatus,
} from "@common/constants";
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
import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import {
  GetMatchDayQueryDto,
  GetMatchDaysQueryDto,
  GetMatchesQueryDto,
} from "./dto/matches.query.dto";
import {
  ChampionshipMatchesDto,
  MatchDaysResponseDto,
  MatchDetailResponseDto,
  MatchPlayerStatsResponseDto,
  MatchResponseDto,
} from "./dto/matches.response.dto";
import { matchesCacheTtl } from "./live-cache-ttl";
import { MatchesService } from "./matches.service";

@ApiTags("matches")
@Controller("matches")
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Get()
  @UseInterceptors(CacheInterceptor(matchesCacheTtl))
  @ApiOperation({
    summary: "Get all matches with filters",
    description:
      "Retrieves a paginated list of matches with optional filtering by level, division, category, gender, and more. A live match has its score so far. Results are cached for 60 seconds, or 5 seconds when they hold a live match.",
  })
  @ApiEnvelopePage(MatchResponseDto, "List of matches successfully retrieved")
  @ApiBadQuery()
  async getMatches(
    @Query() query: GetMatchesQueryDto,
  ): Promise<PaginatedResponseDto<MatchResponseDto>> {
    return this.matchesService.findMatches(query);
  }

  @Get("by-championship")
  @UseInterceptors(CacheInterceptor(matchesCacheTtl))
  @ApiOperation({
    summary: "Get one day's matches, grouped by championship",
    description:
      "Retrieves the matches of one competition day (Europe/Paris), grouped by championship and paginated by championship, most prominent first: level (national, regional, departmental), then category (Seniors, then U21 down to U11), then division, then championship ID. Within a championship, by pool letter, then tip-off, then match ID. Takes the matches list's competition filters. A live match has its score so far. Results are cached for 60 seconds, or 5 seconds when they hold a live match.",
  })
  @ApiEnvelopePage(
    ChampionshipMatchesDto,
    "The day's championships with their matches (may be empty)",
  )
  @ApiBadQuery()
  async getMatchDay(
    @Query() query: GetMatchDayQueryDto,
  ): Promise<PaginatedResponseDto<ChampionshipMatchesDto>> {
    return this.matchesService.findMatchDay(query);
  }

  @Get("days")
  @UseInterceptors(CacheInterceptor(CACHE_TTL.DYNAMIC_DATA))
  @ApiOperation({
    summary: "Get the match days around a date",
    description:
      "Retrieves the latest competition day before the date with a match, and the earliest after it (Europe/Paris), for a page with no match that day to look back and ahead. Results are cached for 1 minute.",
  })
  @ApiEnvelope(MatchDaysResponseDto, "The nearest match days on either side")
  @ApiBadQuery()
  async getMatchDays(
    @Query() query: GetMatchDaysQueryDto,
  ): Promise<MatchDaysResponseDto> {
    return this.matchesService.findMatchDays(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get match by ID",
    description:
      "Retrieves detailed information about a specific match including teams, pool, and events. " +
      "A live match is sent with `Cache-Control: public, s-maxage=5`: it changes with every tick of the engine.",
  })
  @ApiIdParam("id", "Match")
  @ApiEnvelope(MatchDetailResponseDto, "Match successfully retrieved")
  @ApiNotFound("Match")
  async getMatchById(
    @Param("id", ParseEntityIdPipe) matchId: number,
    // passthrough: the return value is still the response, through the
    // interceptors; the handler only adds a header.
    @Res({ passthrough: true }) response: Response,
  ): Promise<MatchDetailResponseDto> {
    const match = await this.matchesService.findMatchById(matchId);
    if (match.status === MatchStatus.LIVE) {
      response.setHeader("Cache-Control", LIVE_MATCH_CACHE_CONTROL);
    }
    return match;
  }

  @Get(":id/player-stats")
  @ApiOperation({
    summary: "Get player stats for a match",
    description:
      "Retrieves all player statistics for a specific match, grouped by team",
  })
  @ApiIdParam("id", "Match")
  @ApiEnvelope(
    MatchPlayerStatsResponseDto,
    "Player stats successfully retrieved",
  )
  @ApiNotFound("Match")
  async getPlayerMatchStats(
    @Param("id", ParseEntityIdPipe) matchId: number,
  ): Promise<MatchPlayerStatsResponseDto> {
    return this.matchesService.findPlayerMatchStatsByMatchId(matchId);
  }
}
