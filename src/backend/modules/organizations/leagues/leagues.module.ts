// src/backend/modules/organizations/leagues/leagues.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { LeaguesController } from "./leagues.controller";
import { LeaguesService } from "./leagues.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [LeaguesController],
  providers: [LeaguesService],
})
export class LeaguesModule {}
