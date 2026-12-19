// apps/backend/modules/organizations/clubs/clubs.service.ts
import {
  Category,
  CompetitionLevel,
  Gender,
  MatchStatus,
} from "@common/constants";
import { PaginatedResponseDto } from "@common/dto";
import {
  buildChampionshipWhere,
  buildClubOrganizationWhere,
  computeLiveStandings,
  computeStandings,
  ffbbClubUrl,
  nameContains,
  resolvePagination,
  STANDING_MATCH_SELECT,
  toPage,
} from "@common/utils";
import { MatchesService } from "@modules/matches/matches.service";
import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "prisma/prisma.service";

import { Prisma } from "../../../prisma/generated/prisma/client";
import type { GetClubsQueryDto } from "./dto/clubs.query.dto";
import {
  ClubBasicResponseDto,
  ClubDetailedResponseDto,
  ClubTeamStandingDto,
  TeamStandingDto,
} from "./dto/clubs.response.dto";

/**
 * Used for map initialization and paginated list endpoints.
 * Note: latitude and longitude are inferred as Prisma.Decimal by Prisma.
 */
const CLUB_BASIC_SELECT = {
  id: true,
  name: true,
  city: true,
  zipCode: true,
  latitude: true,
  longitude: true,
  committeeId: true,
  committee: { select: { leagueId: true } },
} satisfies Prisma.ClubsDefaultArgs["select"];

type ClubBasicSelectResult = Prisma.ClubsGetPayload<{
  select: typeof CLUB_BASIC_SELECT;
}>;

/**
 * teams with their pool and championship. Standings are read separately, a
 * whole pool at a time, since a rank depends on the pool's other teams.
 */
const CLUB_DETAILED_SELECT = {
  id: true,
  name: true,
  city: true,
  zipCode: true,
  address: true,
  code: true,
  committee: { select: { id: true, departmentName: true } },
  teams: {
    select: {
      id: true,
      number: true,
      poolId: true,
      pool: {
        select: {
          id: true,
          letter: true,
          championship: {
            select: {
              id: true,
              category: true,
              gender: true,
              level: true,
              division: true,
            },
          },
        },
      },
    },
    orderBy: { number: "asc" },
  },
} satisfies Prisma.ClubsDefaultArgs["select"];

type ClubDetailedSelectResult = Prisma.ClubsGetPayload<{
  select: typeof CLUB_DETAILED_SELECT;
}>;

/** A team's standings row, with its rank, its pool and the pool's size. */
type RankedStanding = ReturnType<typeof computeStandings>[number] & {
  poolId: number;
  poolSize: number;
};

@Injectable()
export class ClubsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matchesService: MatchesService,
  ) {}

  /**
   * Retrieves all clubs without filtering.
   * Used for map initialization where all club coordinates are needed at once.
   *
   * @returns Flat array of all clubs
   */
  async findAllClubs(): Promise<ClubBasicResponseDto[]> {
    const clubs = await this.prisma.client.clubs.findMany({
      select: CLUB_BASIC_SELECT,
      orderBy: { name: "asc" },
    });

    return clubs.map((club) => this.mapToBasicDto(club));
  }

  /**
   * Finds clubs based on various filters.
   * Supports filtering by competition level, committee, league and name search.
   *
   * @param filters - Filter criteria
   * @returns Array of clubs matching the filters
   */
  async findClubsByFilters(
    filters: GetClubsQueryDto,
  ): Promise<PaginatedResponseDto<ClubBasicResponseDto>> {
    const { page, limit, skip } = resolvePagination(filters);

    const championship = buildChampionshipWhere({ level: filters.level });
    const where: Prisma.ClubsWhereInput = {
      ...buildClubOrganizationWhere(filters),
      ...(filters.search ? { name: nameContains(filters.search) } : {}),
      ...(championship ? { teams: { some: { pool: { championship } } } } : {}),
    };

    const [clubs, total] = await Promise.all([
      this.prisma.client.clubs.findMany({
        where,
        select: CLUB_BASIC_SELECT,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.client.clubs.count({ where }),
    ]);

    return toPage(
      clubs.map((club) => this.mapToBasicDto(club)),
      total,
      { page, limit },
    );
  }

  /**
   * Finds a club by its ID with detailed information including teams, each
   * with its rank and record in its pool.
   *
   * The teams and completed matches of every pool the club plays in are read
   * in two queries and ranked by `computeStandings`, the function behind the
   * pool standings endpoint, so a team's rank here and in its pool's table
   * cannot disagree. A pool holds at most twelve teams and 132 matches.
   *
   * @param clubId - The club ID
   * @returns Detailed club information
   */
  async findClubById(clubId: number): Promise<ClubDetailedResponseDto> {
    const club = await this.prisma.client.clubs.findUnique({
      where: { id: clubId },
      select: CLUB_DETAILED_SELECT,
    });

    if (!club) {
      throw new NotFoundException(`Club with ID ${clubId} not found`);
    }

    const standings = await this.findRankedStandings(club.teams);

    return this.mapToDetailedDto(club, standings);
  }

  /**
   * A club's teams, each ranked in its pool as it stands: the pool's
   * completed matches and, at their current score, its matches being played,
   * ranked by `computeLiveStandings`, the function behind the pool table as it
   * stands, so the two cannot disagree. A club with no team, or no club,
   * gives none.
   *
   * @param clubId - the club's id
   * @returns the club's teams' rows, by team id
   */
  async findTeamStandings(clubId: number): Promise<ClubTeamStandingDto[]> {
    const teams = await this.prisma.client.teams.findMany({
      where: { clubId },
      select: { id: true, poolId: true },
      orderBy: { id: "asc" },
    });
    const poolIds = [...new Set(teams.map((team) => team.poolId))];
    if (poolIds.length === 0) return [];

    const [pools, live] = await Promise.all([
      this.readPools(poolIds),
      this.matchesService.findLiveResults(poolIds),
    ]);

    const rows = new Map<number, ClubTeamStandingDto>();
    for (const [poolId, { teamIds, completed }] of pools) {
      const playing = live.filter((match) => match.poolId === poolId);
      for (const row of computeLiveStandings(teamIds, completed, playing)) {
        rows.set(row.teamId, {
          ...this.mapStanding({ ...row, poolId, poolSize: teamIds.length }),
          teamId: row.teamId,
          officialRank: row.officialRank,
          isPlaying: row.isPlaying,
        });
      }
    }
    return teams.map((team) => rows.get(team.id)!);
  }

  /**
   * The teams and completed matches of each of the given pools, read in two
   * queries.
   */
  private async readPools(poolIds: number[]) {
    const [poolTeams, poolMatches] = await Promise.all([
      this.prisma.client.teams.findMany({
        where: { poolId: { in: poolIds } },
        select: { id: true, poolId: true },
      }),
      this.prisma.client.matches.findMany({
        where: {
          homeTeam: { poolId: { in: poolIds } },
          status: MatchStatus.COMPLETED,
        },
        select: {
          homeTeam: { select: { poolId: true } },
          ...STANDING_MATCH_SELECT,
        },
      }),
    ]);
    return new Map(
      poolIds.map((poolId) => [
        poolId,
        {
          teamIds: poolTeams
            .filter((team) => team.poolId === poolId)
            .map((team) => team.id),
          completed: poolMatches.filter(
            (match) => match.homeTeam.poolId === poolId,
          ),
        },
      ]),
    );
  }

  /**
   * Computes the standings of every pool the given teams play in, and returns
   * each of those teams' ranked row, keyed by team id.
   */
  private async findRankedStandings(
    teams: { id: number; poolId: number }[],
  ): Promise<Map<number, RankedStanding>> {
    const poolIds = [...new Set(teams.map((team) => team.poolId))];
    if (poolIds.length === 0) return new Map();

    const clubTeamIds = new Set(teams.map((team) => team.id));
    const ranked = new Map<number, RankedStanding>();
    for (const [poolId, { teamIds, completed }] of await this.readPools(
      poolIds,
    )) {
      for (const standing of computeStandings(teamIds, completed)) {
        if (clubTeamIds.has(standing.teamId)) {
          ranked.set(standing.teamId, {
            ...standing,
            poolId,
            poolSize: teamIds.length,
          });
        }
      }
    }
    return ranked;
  }

  /**
   * Maps a basic club entity to a response DTO.
   * Converts Prisma Decimal types to numbers.
   *
   * @param club - Prisma club select result
   * @returns ClubBasicResponseDto
   */
  private mapToBasicDto(club: ClubBasicSelectResult): ClubBasicResponseDto {
    return {
      id: club.id,
      name: club.name,
      city: club.city,
      zipCode: club.zipCode,
      latitude: club.latitude ? club.latitude.toNumber() : null,
      longitude: club.longitude ? club.longitude.toNumber() : null,
      committeeId: club.committeeId,
      leagueId: club.committee.leagueId,
    };
  }

  /**
   * Maps a detailed club entity and its teams' ranked standings to a response
   * DTO.
   *
   * @param club - Prisma club select result
   * @param standings - each team's ranked standings row, keyed by team id
   * @returns ClubDetailedResponseDto
   */
  private mapToDetailedDto(
    club: ClubDetailedSelectResult,
    standings: Map<number, RankedStanding>,
  ): ClubDetailedResponseDto {
    return {
      id: club.id,
      name: club.name,
      city: club.city,
      zipCode: club.zipCode,
      address: club.address,
      committee: {
        id: club.committee.id,
        department: { name: club.committee.departmentName },
      },
      ffbbUrl: ffbbClubUrl(club.code),
      teams: club.teams.map((team) => ({
        id: team.id,
        number: team.number,
        category: team.pool.championship.category as Category,
        gender: team.pool.championship.gender as Gender,
        pool: {
          id: team.pool.id,
          letter: team.pool.letter,
          championship: {
            id: team.pool.championship.id,
            level: team.pool.championship.level as CompetitionLevel,
            division: team.pool.championship.division,
          },
        },
        // Every team of a pool has a row in its standings.
        standing: this.mapStanding(standings.get(team.id)!),
      })),
    };
  }

  private mapStanding(standing: RankedStanding): TeamStandingDto {
    return {
      rank: standing.rank,
      poolSize: standing.poolSize,
      points: standing.points,
      gamesPlayed: standing.gamesPlayed,
      gamesWon: standing.gamesWon,
      gamesLost: standing.gamesLost,
      gamesForfeited: standing.gamesForfeited,
      pointDifference: standing.pointDifference,
      poolId: standing.poolId,
    };
  }
}
