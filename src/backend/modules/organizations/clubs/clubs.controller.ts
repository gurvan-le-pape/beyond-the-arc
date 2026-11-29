// src/backend/modules/organizations/clubs/clubs.controller.ts
import { CACHE_TTL } from "@common/constants";
import {
  ApiEnvelope,
  ApiEnvelopeList,
  ApiEnvelopePage,
} from "@common/decorators";
import { ApiErrorResponseDto, PaginatedResponseDto } from "@common/dto";
import { CacheInterceptor } from "@common/interceptors";
import { ParseEntityIdPipe } from "@common/pipes";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";

import { ClubsService } from "./clubs.service";
import { GetClubsQueryDto } from "./dto/clubs.query.dto";
import {
  ClubBasicResponseDto,
  ClubDetailedResponseDto,
} from "./dto/clubs.response.dto";

@ApiTags("clubs")
@Controller("clubs")
export class ClubsController {
  constructor(private readonly clubsService: ClubsService) {}

  @Get("all")
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get all clubs without filtering",
    description:
      "Retrieves all clubs without any filtering or pagination. Intended for map initialization where all club coordinates are needed at once. Results are cached for 5 minutes.",
  })
  @ApiEnvelopeList(ClubBasicResponseDto, "Flat list of all clubs")
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    type: ApiErrorResponseDto,
  })
  async getAllClubs(): Promise<ClubBasicResponseDto[]> {
    return this.clubsService.findAllClubs();
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.MODERATE_DATA }))
  @ApiOperation({
    summary: "Get clubs with filters and pagination",
    description:
      "Retrieves clubs filtered by competition level, committee, league and name search. Supports pagination via page and limit parameters. Results are cached for 5 minutes.",
  })
  @ApiEnvelopePage(
    ClubBasicResponseDto,
    "Paginated list of clubs matching the filters",
  )
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid query parameters",
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: [
        "Level must be one of: regional, departmental",
        "committeeId must be a number",
        "page must not be less than 1",
      ],
      error: "Bad Request",
      path: "/api/clubs?level=invalid&committeeId=abc",
      timestamp: "2024-02-05T10:00:00Z",
    },
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    type: ApiErrorResponseDto,
  })
  async getClubs(
    @Query() query: GetClubsQueryDto,
  ): Promise<PaginatedResponseDto<ClubBasicResponseDto>> {
    return this.clubsService.findClubsByFilters(query);
  }

  @Get(":id")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get club by ID",
    description:
      "Retrieves detailed information about a specific club including all teams, pools, and leaderboard data",
  })
  @ApiParam({
    name: "id",
    description: "Club ID",
    type: Number,
    example: 1,
  })
  @ApiEnvelope(ClubDetailedResponseDto, "Club successfully retrieved")
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Club not found",
    type: ApiErrorResponseDto,
    example: {
      statusCode: 404,
      message: "Club with ID 999 not found",
      error: "Not Found",
      path: "/api/clubs/999",
      timestamp: "2024-02-05T10:00:00Z",
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid ID format",
    type: ApiErrorResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: "Internal server error",
    type: ApiErrorResponseDto,
  })
  async getClubById(
    @Param("id", ParseEntityIdPipe) id: number,
  ): Promise<ClubDetailedResponseDto> {
    return this.clubsService.findClubById(id);
  }
}
