// src/backend/modules/competitions/pools/pools.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { PoolsController } from "./pools.controller";
import { PoolsService } from "./pools.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [PoolsController],
  providers: [PoolsService],
})
export class PoolsModule {}
