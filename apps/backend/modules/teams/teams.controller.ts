// apps/backend/modules/teams/teams.controller.ts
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

import { GetTeamsQueryDto } from "./dto/teams.query.dto";
import {
  TeamDetailResponseDto,
  TeamMatchHistoryDto,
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
  @UseInterceptors(CacheInterceptor(CACHE_TTL.MODERATE_DATA))
  @ApiOperation({
    summary: "Get all teams with filters",
    description:
      "Retrieves a paginated list of teams with optional filtering. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(TeamResponseDto, "List of teams successfully retrieved")
  @ApiBadQuery()
  async getTeams(
    @Query() query: GetTeamsQueryDto,
  ): Promise<PaginatedResponseDto<TeamResponseDto>> {
    return this.teamsService.findTeams(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get team by ID",
    description:
      "Retrieves detailed information about a specific team including its roster with season stats",
  })
  @ApiIdParam("id", "Team")
  @ApiEnvelope(TeamDetailResponseDto, "Team successfully retrieved")
  @ApiNotFound("Team")
  async getTeamById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<TeamDetailResponseDto> {
    return this.teamsService.findTeamById(id);
  }

  @Get(":id/matches")
  @ApiOperation({
    summary: "Get team match history",
    description:
      "Retrieves all matches for a specific team, ordered by date (most recent first). A live match carries its score so far, added up from its events, as every list gives it.",
  })
  @ApiIdParam("id", "Team")
  @ApiEnvelopeList(
    TeamMatchHistoryDto,
    "Match history, most recent first (may be empty)",
  )
  async getTeamMatchHistory(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<TeamMatchHistoryDto[]> {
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
  @Get(":id/shots")
  @ApiOperation({
    summary: "Get a team's shots",
    description:
      "Retrieves every shot a specific team took, with its location and event type, across all their matches, blocked attempts included. Shots its players blocked or fouled are excluded.",
  })
  @ApiIdParam("id", "Team")
  @ApiEnvelopeList(ShotDto, "Shots successfully retrieved")
  async getShotsByTeamId(
    @Param("id", ParseEntityIdPipe) teamId: number,
  ): Promise<ShotDto[]> {
    return this.matchesService.findShotsByTeamId(teamId);
  }
}
