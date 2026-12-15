// apps/backend/modules/players/players.module.ts
import { MatchesModule } from "@modules/matches/matches.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { PlayersController } from "./players.controller";
import { PlayersService } from "./players.service";

@Module({
  imports: [PrismaModule, MatchesModule],
  controllers: [PlayersController],
  providers: [PlayersService],
})
export class PlayersModule {}
