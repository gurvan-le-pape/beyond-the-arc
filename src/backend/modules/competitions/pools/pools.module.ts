// src/backend/modules/competitions/pools/pools.module.ts
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { PoolsController } from "./pools.controller";
import { PoolsService } from "./pools.service";

@Module({
  imports: [PrismaModule],
  controllers: [PoolsController],
  providers: [PoolsService],
})
export class PoolsModule {}
