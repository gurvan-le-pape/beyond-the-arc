// src/backend/modules/stats/stats.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { StatsController } from "./stats.controller";
import { StatsService } from "./stats.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
