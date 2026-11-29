// src/backend/modules/players/players.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiEnvelope,
  ApiEnvelopeList,
  ApiEnvelopePage,
} from "@common/decorators";
import { ApiErrorResponseDto, PaginatedResponseDto } from "@common/dto";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { ShotDto } from "@modules/matches/dto/matches.response.dto";
import { MatchesService } from "@modules/matches/matches.service";
import {
  Controller,
  Get,
  HttpStatus,
  Param,
  Query,
  UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";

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
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid query parameters",
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: [
        'level must be either "regional" or "departmental"',
        "clubId must be a valid number",
      ],
      error: "Bad Request",
      path: "/api/players?level=invalid&clubId=abc",
      timestamp: "2024-02-05T10:00:00Z",
    },
  })
  async getPlayers(
    @Query() query: GetPlayersQueryDto,
  ): Promise<PaginatedResponseDto<PlayerResponseDto>> {
    return this.playersService.findAllPlayers(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get player by ID",
    description:
      "Retrieves detailed information about a specific player including team information and season stats",
  })
  @ApiParam({
    name: "id",
    description: "Player ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelope(PlayerDetailResponseDto, "Player successfully retrieved")
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Player not found",
    type: ApiErrorResponseDto,
    example: {
      statusCode: 404,
      message: "Player with ID 999 not found",
      error: "Not Found",
      path: "/api/players/999",
      timestamp: "2024-02-05T10:00:00Z",
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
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
  @ApiParam({
    name: "id",
    description: "Player ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelope(
    PlayerMatchHistoryResponseDto,
    "Match history successfully retrieved",
  )
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Player not found",
    type: ApiErrorResponseDto,
    example: {
      statusCode: 404,
      message: "Player with ID 999 not found",
      error: "Not Found",
      path: "/api/players/999/matches",
      timestamp: "2024-02-05T10:00:00Z",
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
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
  @ApiParam({
    name: "playerId",
    description: "Player ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelopeList(ShotDto, "Shots successfully retrieved")
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getShotsByPlayerId(
    @Param("playerId", ParseEntityIdPipe) playerId: number,
  ): Promise<ShotDto[]> {
    return this.matchesService.findShotsByPlayerId(playerId);
  }
}
