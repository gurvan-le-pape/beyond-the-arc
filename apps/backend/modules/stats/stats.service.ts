// apps/backend/modules/stats/stats.service.ts
import { CompetitionLevel } from "@common/constants";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "prisma/prisma.service";

import { StatsResponseDto } from "./dto/stats.response.dto";

/**
 * Service handling platform-wide statistics.
 * Runs all counts in parallel for efficiency.
 */
@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns platform-wide entity counts.
   * All queries run in parallel via Promise.all.
   *
   * @returns StatsResponseDto with counts for all entities
   */
  async getStats(): Promise<StatsResponseDto> {
    const [
      clubs,
      teams,
      players,
      matches,
      leagues,
      committees,
      championshipsByLevel,
    ] = await Promise.all([
      this.prisma.client.clubs.count(),
      this.prisma.client.teams.count(),
      this.prisma.client.players.count(),
      this.prisma.client.matches.count(),
      this.prisma.client.leagues.count(),
      this.prisma.client.committees.count(),
      this.prisma.client.championships.groupBy({
        by: ["level"],
        _count: { _all: true },
      }),
    ]);
    // A level with no championship has no group: it counts 0.
    const countAt = (level: CompetitionLevel) =>
      championshipsByLevel.find((group) => group.level === level)?._count
        ._all ?? 0;

    return {
      clubs,
      teams,
      players,
      matches,
      leagues,
      committees,
      championshipsByLevel: {
        national: countAt(CompetitionLevel.NATIONAL),
        regional: countAt(CompetitionLevel.REGIONAL),
        departmental: countAt(CompetitionLevel.DEPARTMENTAL),
      },
    } satisfies StatsResponseDto;
  }
}
