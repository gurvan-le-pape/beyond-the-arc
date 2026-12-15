// apps/backend/modules/teams/teams.module.ts
import { MatchesModule } from "@modules/matches/matches.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { TeamsController } from "./teams.controller";
import { TeamsService } from "./teams.service";

@Module({
  imports: [PrismaModule, MatchesModule],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
