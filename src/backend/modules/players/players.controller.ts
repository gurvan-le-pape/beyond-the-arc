// src/backend/modules/players/players.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiBadQuery,
  ApiEnvelope,
  ApiEnvelopeList,
  ApiEnvelopePage,
  ApiIdParam,
  ApiNotFound,
} from "@common/decorators";
import { PaginatedResponseDto } from "@common/dto";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { ShotDto } from "@modules/matches/dto/matches.response.dto";
import { MatchesService } from "@modules/matches/matches.service";
import { Controller, Get, Param, Query, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { GetPlayersQueryDto } from "./dto/players.query.dto";
import {
  PlayerDetailResponseDto,
  PlayerMatchHistoryResponseDto,
  PlayerResponseDto,
} from "./dto/players.response.dto";
import { PlayersService } from "./players.service";

@ApiTags("players")
@Controller("players")
export class PlayersController {
  constructor(
    private readonly playersService: PlayersService,
    private readonly matchesService: MatchesService,
  ) {}

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get all players with filters",
    description:
      "Retrieves a paginated list of players with optional filtering by level, club, team, category, gender, and more. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(PlayerResponseDto, "List of players successfully retrieved")
  @ApiBadQuery()
  async getPlayers(
    @Query() query: GetPlayersQueryDto,
  ): Promise<PaginatedResponseDto<PlayerResponseDto>> {
    return this.playersService.findPlayers(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get player by ID",
    description:
      "Retrieves detailed information about a specific player including team information and season stats",
  })
  @ApiIdParam("id", "Player")
  @ApiEnvelope(PlayerDetailResponseDto, "Player successfully retrieved")
  @ApiNotFound("Player")
  async getPlayerById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<PlayerDetailResponseDto> {
    return this.playersService.findPlayerById(id);
  }

  @Get(":id/matches")
  @ApiOperation({
    summary: "Get player match history",
    description:
      "Retrieves all matches for a specific player with their statistics, ordered by date (most recent first)",
  })
  @ApiIdParam("id", "Player")
  @ApiEnvelope(
    PlayerMatchHistoryResponseDto,
    "Match history successfully retrieved",
  )
  @ApiNotFound("Player")
  async getPlayerMatchHistory(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<PlayerMatchHistoryResponseDto> {
    return this.playersService.findPlayerMatchHistory(id);
  }

  /**
   * Retrieve every shot a player took, for their season shot chart.
   *
   * Moderate caching: a finished match's shots never change, so the only
   * staleness is a just-generated match reaching the chart up to one TTL late. A player's season is a few hundred shots at ~55 bytes each, well
   * within the per-entry body CACHE_MAX_ENTRIES was sized against.
   *
   * @param playerId - The player ID
   * @returns The player's shots, location and type
   */
  @Get(":playerId/shots")
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get a player's shots",
    description:
      "Retrieves every shot a specific player took, with its location and event type, across all their matches, blocked attempts included. Shots the player only assisted on are excluded. Results are cached for 5 minutes.",
  })
  @ApiIdParam("playerId", "Player")
  @ApiEnvelopeList(ShotDto, "Shots successfully retrieved")
  async getShotsByPlayerId(
    @Param("playerId", ParseEntityIdPipe) playerId: number,
  ): Promise<ShotDto[]> {
    return this.matchesService.findShotsByPlayerId(playerId);
  }
}
