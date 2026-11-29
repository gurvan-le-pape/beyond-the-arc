// src/backend/modules/teams/teams.controller.ts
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

import { GetTeamsQueryDto } from "./dto/teams.query.dto";
import {
  TeamDetailResponseDto,
  TeamMatchHistoryResponseDto,
  TeamResponseDto,
} from "./dto/teams.response.dto";
import { TeamsService } from "./teams.service";

@ApiTags("teams")
@Controller("teams")
export class TeamsController {
  constructor(
    private readonly teamsService: TeamsService,
    private readonly matchesService: MatchesService,
  ) {}

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get all teams with filters",
    description:
      "Retrieves a paginated list of teams with optional filtering. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(TeamResponseDto, "List of teams successfully retrieved")
  async getTeams(
    @Query() query: GetTeamsQueryDto,
  ): Promise<PaginatedResponseDto<TeamResponseDto>> {
    return this.teamsService.findAllTeams(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get team by ID",
    description:
      "Retrieves detailed information about a specific team including its roster with season stats",
  })
  @ApiParam({ name: "id", description: "Team ID", type: Number, example: 1 })
  @ApiEnvelope(TeamDetailResponseDto, "Team successfully retrieved")
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Team not found",
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getTeamById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<TeamDetailResponseDto> {
    return this.teamsService.findTeamById(id);
  }

  @Get(":id/matches")
  @ApiOperation({
    summary: "Get team match history",
    description:
      "Retrieves all matches for a specific team, ordered by date (most recent first)",
  })
  @ApiParam({ name: "id", description: "Team ID", type: Number, example: 1 })
  @ApiEnvelope(
    TeamMatchHistoryResponseDto,
    "Match history successfully retrieved",
  )
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Team not found",
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getTeamMatchHistory(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<TeamMatchHistoryResponseDto> {
    return this.teamsService.findTeamMatchHistory(id);
  }

  /**
   * Retrieve every shot a team took, for its season shot chart.
   *
   * Uncached, for size rather than freshness — a finished match's shots never
   * change. A team takes ~50 shots a game, so a full season is ~1,100 shots,
   * ~60 KB serialized: above the ~50 KB per-entry body CACHE_MAX_ENTRIES was
   * sized against, and keyed by one of 60,168 teams, all reachable
   * unauthenticated. See `common/constants/cache-max-entries.ts`.
   *
   * @param teamId - The team ID
   * @returns The team's shots, location and type
   */
  @Get(":teamId/shots")
  @ApiOperation({
    summary: "Get a team's shots",
    description:
      "Retrieves every shot a specific team took, with its location and event type, across all their matches, blocked attempts included. Shots its players blocked or fouled are excluded.",
  })
  @ApiParam({
    name: "teamId",
    description: "Team ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelopeList(ShotDto, "Shots successfully retrieved")
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  async getShotsByTeamId(
    @Param("teamId", ParseEntityIdPipe) teamId: number,
  ): Promise<ShotDto[]> {
    return this.matchesService.findShotsByTeamId(teamId);
  }
}
