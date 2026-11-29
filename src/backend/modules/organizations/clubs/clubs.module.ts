// src/backend/modules/organizations/clubs/clubs.module.ts
import { CommonModule } from "@common/common.module";
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { ClubsController } from "./clubs.controller";
import { ClubsService } from "./clubs.service";

@Module({
  imports: [PrismaModule, CommonModule],
  controllers: [ClubsController],
  providers: [ClubsService],
})
export class ClubsModule {}
