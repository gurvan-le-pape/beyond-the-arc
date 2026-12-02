// src/backend/modules/organizations/committees/committees.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiBadQuery,
  ApiEnvelope,
  ApiEnvelopeList,
  ApiIdParam,
  ApiNotFound,
} from "@common/decorators";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import { Controller, Get, Param, Query, UseInterceptors } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { CommitteesService } from "./committees.service";
import { GetCommitteesQueryDto } from "./dto/committees.query.dto";
import {
  CommitteeDetailResponseDto,
  CommitteeResponseDto,
} from "./dto/committees.response.dto";

@ApiTags("committees")
@Controller("committees")
export class CommitteesController {
  constructor(private readonly committeesService: CommitteesService) {}

  @Get()
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get committees (departmental committees)",
    description:
      "Retrieves committees, optionally filtered by league ID. If no filter is provided, returns all departmental committees. Results are cached for 5 minutes.",
  })
  @ApiEnvelopeList(
    CommitteeResponseDto,
    "List of committees successfully retrieved",
  )
  @ApiBadQuery()
  async getCommittees(
    @Query() query: GetCommitteesQueryDto,
  ): Promise<CommitteeResponseDto[]> {
    if (query.leagueId !== undefined) {
      return this.committeesService.findCommitteesByLeague(query.leagueId);
    }

    return this.committeesService.findAllCommittees();
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get committee by ID",
    description: "Retrieves detailed information about a specific committee",
  })
  @ApiIdParam("id", "Committee")
  @ApiEnvelope(CommitteeDetailResponseDto, "Committee successfully retrieved")
  @ApiNotFound("Committee")
  async getCommitteeById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<CommitteeDetailResponseDto> {
    return this.committeesService.findCommitteeById(id);
  }
}
