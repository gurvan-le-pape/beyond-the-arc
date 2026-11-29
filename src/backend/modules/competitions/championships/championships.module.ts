// src/backend/modules/competitions/championships/championships.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { ChampionshipsController } from "./championships.controller";
import { ChampionshipsService } from "./championships.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [ChampionshipsController],
  providers: [ChampionshipsService],
})
export class ChampionshipsModule {}
