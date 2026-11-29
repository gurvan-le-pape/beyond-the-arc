// src/backend/modules/stats/stats.controller.ts
import { CACHE_TTL } from "@common/constants";
import { ApiEnvelope } from "@common/decorators";
import { CacheInterceptor } from "@common/interceptors";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";

import { StatsResponseDto } from "./dto/stats.response.dto";
import { StatsService } from "./stats.service";

@ApiTags("stats")
@Controller("stats")
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CacheInterceptor({ ttl: CACHE_TTL.DYNAMIC_DATA }))
  @ApiOperation({
    summary: "Get platform statistics",
    description: "Returns platform-wide entity counts. Cached for 60 seconds.",
  })
  @ApiEnvelope(StatsResponseDto, "Statistics successfully retrieved")
  async getStats(): Promise<StatsResponseDto> {
    return this.statsService.getStats();
  }
}
