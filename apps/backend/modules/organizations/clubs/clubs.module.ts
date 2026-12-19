// apps/backend/modules/organizations/clubs/clubs.module.ts
import { MatchesModule } from "@modules/matches/matches.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { ClubsController } from "./clubs.controller";
import { ClubsService } from "./clubs.service";

@Module({
  imports: [PrismaModule, MatchesModule],
  controllers: [ClubsController],
  providers: [ClubsService],
})
export class ClubsModule {}
