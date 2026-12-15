// apps/backend/modules/organizations/leagues/leagues.service.ts
import { ffbbLeagueUrl } from "@common/utils";
import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "prisma/prisma.service";

import { Prisma } from "../../../prisma/generated/prisma/client";
import { LeagueResponseDto } from "./dto/leagues.response.dto";

const LEAGUE_SELECT = {
  id: true,
  name: true,
  address: true,
  regionCode: true,
  regionName: true,
  committees: {
    select: {
      _count: { select: { clubs: true } },
      // One club is enough: its code carries the league's FFBB code.
      clubs: {
        select: { code: true },
        where: { code: { not: null } },
        take: 1,
      },
    },
  },
} as const;

type LeagueSelectResult = Prisma.LeaguesGetPayload<{
  select: typeof LEAGUE_SELECT;
}>;

@Injectable()
export class LeaguesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves all regional leagues.
   *
   * @returns Array of league DTOs
   */
  async findAllLeagues(): Promise<LeagueResponseDto[]> {
    const leagues = await this.prisma.client.leagues.findMany({
      select: LEAGUE_SELECT,
      orderBy: { name: "asc" },
    });

    return leagues.map((l) => this.mapToDto(l));
  }

  /**
   * Finds a league by its ID.
   *
   * @param leagueId - The league ID
   * @returns League DTO
   * @throws NotFoundException if league doesn't exist
   */
  async findLeagueById(leagueId: number): Promise<LeagueResponseDto> {
    const league = await this.prisma.client.leagues.findUnique({
      where: { id: leagueId },
      select: LEAGUE_SELECT,
    });

    if (!league) {
      throw new NotFoundException(`League with ID ${leagueId} not found`);
    }

    return this.mapToDto(league);
  }

  private mapToDto(league: LeagueSelectResult): LeagueResponseDto {
    const clubCount = league.committees.reduce(
      (sum, c) => sum + c._count.clubs,
      0,
    );
    return {
      id: league.id,
      name: league.name,
      address: league.address,
      region: { code: league.regionCode, name: league.regionName },
      clubCount,
      committeeCount: league.committees.length,
      ffbbUrl: ffbbLeagueUrl(
        league.committees.find((c) => c.clubs.length)?.clubs[0].code ?? null,
      ),
    } satisfies LeagueResponseDto;
  }
}
