// src/backend/modules/organizations/leagues/leagues.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiEnvelope,
  ApiEnvelopeList,
  ApiIdParam,
  ApiNotFound,
} from "@common/decorators";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { Controller, Get, Param, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { LeagueResponseDto } from "./dto/leagues.response.dto";
import { LeaguesService } from "./leagues.service";

@ApiTags("leagues")
@Controller("leagues")
export class LeaguesController {
  constructor(private readonly leaguesService: LeaguesService) {}

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.STATIC_DATA }))
  @ApiOperation({
    summary: "Get all regional leagues",
    description:
      "Retrieves a list of all regional leagues. Results are cached for 10 minutes as this data rarely changes.",
  })
  @ApiEnvelopeList(
    LeagueResponseDto,
    "List of regional leagues successfully retrieved",
  )
  async getAllLeagues(): Promise<LeagueResponseDto[]> {
    return this.leaguesService.findAllLeagues();
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get league by ID",
    description:
      "Retrieves detailed information about a specific regional league",
  })
  @ApiIdParam("id", "League")
  @ApiEnvelope(LeagueResponseDto, "League successfully retrieved")
  @ApiNotFound("League")
  async getLeagueById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<LeagueResponseDto> {
    return this.leaguesService.findLeagueById(id);
  }
}
