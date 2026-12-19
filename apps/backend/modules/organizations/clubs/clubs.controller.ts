// apps/backend/modules/organizations/clubs/clubs.controller.ts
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
import { liveStandingsCacheTtl } from "@modules/matches/live-cache-ttl";
import { MatchesService } from "@modules/matches/matches.service";
import { Controller, Get, Param, Query, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { ClubsService } from "./clubs.service";
import { GetClubsQueryDto } from "./dto/clubs.query.dto";
import {
  ClubBasicResponseDto,
  ClubDetailedResponseDto,
  ClubTeamStandingDto,
  LiveClubsResponseDto,
} from "./dto/clubs.response.dto";

@ApiTags("clubs")
@Controller("clubs")
export class ClubsController {
  constructor(
    private readonly clubsService: ClubsService,
    private readonly matchesService: MatchesService,
  ) {}

  @Get("all")
  @UseInterceptors(CacheInterceptor(CACHE_TTL.MODERATE_DATA))
  @ApiOperation({
    summary: "Get all clubs without filtering",
    description:
      "Retrieves all clubs without any filtering or pagination. Intended for map initialization where all club coordinates are needed at once. Results are cached for 5 minutes.",
  })
  @ApiEnvelopeList(ClubBasicResponseDto, "Flat list of all clubs")
  async getAllClubs(): Promise<ClubBasicResponseDto[]> {
    return this.clubsService.findAllClubs();
  }

  @Get("live")
  @UseInterceptors(CacheInterceptor(CACHE_TTL.LIVE_DATA))
  @ApiOperation({
    summary: "Get the clubs playing now",
    description:
      "Retrieves the IDs of the clubs with a team in a match being played, home or away, for the map to show them. Results are cached for 5 seconds.",
  })
  @ApiEnvelope(LiveClubsResponseDto, "The clubs playing now")
  async getLiveClubs(): Promise<LiveClubsResponseDto> {
    return { clubIds: await this.matchesService.findLiveClubIds() };
  }

  @Get()
  @UseInterceptors(CacheInterceptor(CACHE_TTL.MODERATE_DATA))
  @ApiOperation({
    summary: "Get clubs with filters and pagination",
    description:
      "Retrieves clubs filtered by competition level, committee, league and name search. Supports pagination via page and limit parameters. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(
    ClubBasicResponseDto,
    "Paginated list of clubs matching the filters",
  )
  @ApiBadQuery()
  async getClubs(
    @Query() query: GetClubsQueryDto,
  ): Promise<PaginatedResponseDto<ClubBasicResponseDto>> {
    return this.clubsService.findClubsByFilters(query);
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get club by ID",
    description:
      "Retrieves detailed information about a specific club including all teams, pools, and each team's standing",
  })
  @ApiIdParam("id", "Club")
  @ApiEnvelope(ClubDetailedResponseDto, "Club successfully retrieved")
  @ApiNotFound("Club")
  async getClubById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<ClubDetailedResponseDto> {
    return this.clubsService.findClubById(id);
  }

  @Get(":id/standings")
  @UseInterceptors(CacheInterceptor(liveStandingsCacheTtl))
  @ApiOperation({
    summary: "Get a club's teams' ranks as they stand",
    description:
      "Retrieves each of the club's teams, ranked in its pool as it stands: each match being played counted at its current score, a tied one for neither team, with its official rank and whether it is playing. Cached for 5 seconds while one of the teams is playing, 60 otherwise. An unknown club has no teams.",
  })
  @ApiIdParam("id", "Club")
  @ApiEnvelopeList(ClubTeamStandingDto, "The club's teams' ranks as they stand")
  async getClubTeamStandings(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<ClubTeamStandingDto[]> {
    return this.clubsService.findTeamStandings(id);
  }
}
