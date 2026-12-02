// src/backend/modules/competitions/championships/championships.controller.ts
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

import { ChampionshipsService } from "./championships.service";
import { GetChampionshipsQueryDto } from "./dto/championships.query.dto";
import { ChampionshipResponseDto } from "./dto/championships.response.dto";

@ApiTags("championships")
@Controller("championships")
export class ChampionshipsController {
  constructor(private readonly championshipsService: ChampionshipsService) {}

  @Get(":id")
  @ApiOperation({
    summary: "Get championship by ID",
    description: "Retrieves detailed information about a specific championship",
  })
  @ApiIdParam("id", "Championship")
  @ApiEnvelope(ChampionshipResponseDto, "Championship successfully retrieved")
  @ApiNotFound("Championship")
  async getChampionshipById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<ChampionshipResponseDto> {
    return this.championshipsService.findChampionshipById(id);
  }

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get championships",
    description:
      "Paginated, filtered list of championships. All parameters are optional — omitting them returns all championships across all levels.",
  })
  @ApiEnvelopePage(
    ChampionshipResponseDto,
    "Paginated list of championships successfully retrieved",
  )
  @ApiBadQuery()
  async getChampionships(
    @Query() query: GetChampionshipsQueryDto,
  ): Promise<PaginatedResponseDto<ChampionshipResponseDto>> {
    return this.championshipsService.findChampionships(query);
  }
}
