// src/backend/modules/matches/matches.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { MatchesController } from "./matches.controller";
import { MatchesService } from "./matches.service";
import { PlayerShotsController } from "./player-shots.controller";
import { PoolMatchesController } from "./pool-matches.controller";
import { TeamShotsController } from "./team-shots.controller";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [
    MatchesController,
    PoolMatchesController,
    TeamShotsController,
    PlayerShotsController,
  ],
  providers: [MatchesService],
})
export class MatchesModule {}
