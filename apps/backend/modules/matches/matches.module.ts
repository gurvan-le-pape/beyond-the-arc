// apps/backend/modules/matches/matches.module.ts
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { MatchesController } from "./matches.controller";
import { MatchesService } from "./matches.service";

/**
 * Owns the match and match-event queries. The service is exported because
 * the routes that sit under a pool, a team or a player (their matches and
 * shots) are served by that resource's controller.
 */
@Module({
  imports: [PrismaModule],
  controllers: [MatchesController],
  providers: [MatchesService],
  exports: [MatchesService],
})
export class MatchesModule {}
