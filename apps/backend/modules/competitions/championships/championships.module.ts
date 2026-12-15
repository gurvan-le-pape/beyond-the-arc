// apps/backend/modules/competitions/championships/championships.module.ts
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { ChampionshipsController } from "./championships.controller";
import { ChampionshipsService } from "./championships.service";

@Module({
  imports: [PrismaModule],
  controllers: [ChampionshipsController],
  providers: [ChampionshipsService],
})
export class ChampionshipsModule {}
