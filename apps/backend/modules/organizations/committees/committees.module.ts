// apps/backend/modules/organizations/committees/committees.module.ts
import { Module } from "@nestjs/common";
import { PrismaModule } from "prisma/prisma.module";

import { CommitteesController } from "./committees.controller";
import { CommitteesService } from "./committees.service";

@Module({
  imports: [PrismaModule],
  controllers: [CommitteesController],
  providers: [CommitteesService],
})
export class CommitteesModule {}
