// src/backend/modules/teams/teams.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { TeamsController } from "./teams.controller";
import { TeamsService } from "./teams.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
