// apps/backend/modules/teams/teams.service.ts
import { Category, Gender, MatchStatus } from "@common/constants";
import { PaginatedResponseDto } from "@common/dto";
import {
  aggregateSeasonStats,
  buildClubOrganizationWhere,
  buildPoolScopeWhere,
  CLUB_REF_SELECT,
  mapClubRef,
  mapPlayerSummary,
  mapPoolRef,
  nameContains,
  nonEmpty,
  parseBoxScore,
  POOL_REF_SELECT,
  resolvePagination,
  toPage,
} from "@common/utils";
import { MatchesService } from "@modules/matches/matches.service";
import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "prisma/prisma.service";

import { Prisma } from "../../prisma/generated/prisma/client";
import {
  aggregateTeamSeasonStats,
  type MatchParticipants,
} from "./aggregate-team-season-stats";
import type { GetTeamsQueryDto } from "./dto/teams.query.dto";
import type {
  TeamDetailResponseDto,
  TeamMatchHistoryDto,
  TeamResponseDto,
} from "./dto/teams.response.dto";

const TEAM_SELECT = {
  id: true,
  number: true,
  clubId: true,
  poolId: true,
  club: { select: CLUB_REF_SELECT },
  pool: { select: POOL_REF_SELECT },
} as const;

const TEAM_DETAIL_SELECT = {
  ...TEAM_SELECT,
  players: {
    select: {
      id: true,
      name: true,
      number: true,
      position: true,
      teamId: true,
    },
    orderBy: {
      number: "asc" as const,
    },
  },
} as const;

const TEAM_MATCH_HISTORY_SELECT = {
  id: true,
  startsAt: true,
  status: true,
  homeTeamScore: true,
  awayTeamScore: true,
  forfeit: true,
  homeTeam: {
    select: {
      id: true,
      number: true,
      club: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  awayTeam: {
    select: {
      id: true,
      number: true,
      club: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} as const;

/**
 * Types derived from Prisma select objects.
 * Always in sync with the actual queries.
 */
type TeamSelectResult = Prisma.TeamsGetPayload<{
  select: typeof TEAM_SELECT;
}>;

type TeamDetailSelectResult = Prisma.TeamsGetPayload<{
  select: typeof TEAM_DETAIL_SELECT;
}>;

type MatchSelectResult = Prisma.MatchesGetPayload<{
  select: typeof TEAM_MATCH_HISTORY_SELECT;
}>;

/** The matches a team plays in, home or away. */
function teamMatchesWhere(teamId: number): Prisma.MatchesWhereInput {
  return { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] };
}

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matchesService: MatchesService,
  ) {}

  /**
   * Retrieves one page of the teams matching the filters.
   *
   * @param filters - Optional filters and pagination params
   * @returns Paginated list of teams
   */
  async findTeams(
    filters: GetTeamsQueryDto = {},
  ): Promise<PaginatedResponseDto<TeamResponseDto>> {
    const { page, limit, skip } = resolvePagination(filters);
    const where = this.buildWhereClause(filters);

    const [teams, total] = await Promise.all([
      this.prisma.client.teams.findMany({
        where,
        select: TEAM_SELECT,
        orderBy: [{ club: { name: "asc" } }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.client.teams.count({ where }),
    ]);

    return toPage(
      teams.map((t) => this.mapToDto(t)),
      total,
      { page, limit },
    );
  }

  /**
   * Finds a team by ID with its roster, each player's season stats and the
   * team's.
   *
   * @param id - The team ID
   * @returns Team with full details
   * @throws NotFoundException if team doesn't exist
   */
  async findTeamById(id: number): Promise<TeamDetailResponseDto> {
    const [team, boxScores] = await Promise.all([
      this.prisma.client.teams.findUnique({
        where: { id },
        select: TEAM_DETAIL_SELECT,
      }),
      this.prisma.client.matches.findMany({
        where: { ...teamMatchesWhere(id), status: MatchStatus.COMPLETED },
        select: { id: true, boxScore: true },
      }),
    ]);

    if (!team) {
      throw new NotFoundException(`Team with ID ${id} not found`);
    }

    // One pass over the season's box scores feeds both the roster's stats and
    // the team's. A box score also holds the opponent's players, who are not
    // on this roster and are left out.
    const roster = new Map(
      team.players.map((p) => [p.id, mapPlayerSummary(p)]),
    );
    const matches = boxScores.map((match) => ({
      players: parseBoxScore(match.boxScore, match.id).flatMap(
        ({ playerId, stats }) => {
          const player = roster.get(playerId);
          return player ? [{ player, stats }] : [];
        },
      ),
    }));

    return this.mapToDetailDto(team, matches);
  }

  /**
   * Retrieves match history for a specific team, a live match with its
   * score so far (`MatchesService.liveScores`), as every list gives it.
   *
   * @param teamId - The team ID
   * @returns Array of match history entries; empty for an unknown team, as
   *   every list endpoint answers
   */
  async findTeamMatchHistory(teamId: number): Promise<TeamMatchHistoryDto[]> {
    const matches = await this.prisma.client.matches.findMany({
      where: teamMatchesWhere(teamId),
      select: TEAM_MATCH_HISTORY_SELECT,
      orderBy: { startsAt: "desc" },
    });

    const history = matches.map((match) => this.mapToMatchHistoryDto(match));
    const scores = await this.matchesService.liveScores(
      history
        .filter((match) => match.status === MatchStatus.LIVE)
        .map((match) => match.id),
    );

    return history.map((match) => {
      const score = scores.get(match.id);
      return score
        ? { ...match, homeTeamScore: score.home, awayTeamScore: score.away }
        : match;
    });
  }

  private mapToDto(entity: TeamSelectResult): TeamResponseDto {
    return {
      id: entity.id,
      number: entity.number,
      clubId: entity.clubId,
      seasonYear: entity.pool.championship.seasonYear,
      category: entity.pool.championship.category as Category,
      gender: entity.pool.championship.gender as Gender,
      poolId: entity.poolId,
      club: mapClubRef(entity.club),
      pool: mapPoolRef(entity.pool),
    } satisfies TeamResponseDto;
  }

  /**
   * Maps a Prisma team detail entity to a detail response DTO.
   */
  private mapToDetailDto(
    entity: TeamDetailSelectResult,
    matches: readonly MatchParticipants[],
  ): TeamDetailResponseDto {
    const lines = matches.flatMap((match) => match.players);

    return {
      ...this.mapToDto(entity),
      players: entity.players.map((p) => ({
        ...mapPlayerSummary(p),
        seasonStats: aggregateSeasonStats(
          lines.filter((line) => line.player.id === p.id).map((l) => l.stats),
        ),
      })),
      seasonStats: aggregateTeamSeasonStats(entity.id, matches),
    } satisfies TeamDetailResponseDto;
  }

  /**
   * Maps a Prisma match entity to a match history DTO.
   */
  private mapToMatchHistoryDto(match: MatchSelectResult): TeamMatchHistoryDto {
    return {
      id: match.id,
      startsAt: match.startsAt,
      homeTeam: {
        id: match.homeTeam.id,
        number: match.homeTeam.number,
        club: {
          id: match.homeTeam.club.id,
          name: match.homeTeam.club.name,
        },
      },
      awayTeam: {
        id: match.awayTeam.id,
        number: match.awayTeam.number,
        club: {
          id: match.awayTeam.club.id,
          name: match.awayTeam.club.name,
        },
      },
      status: match.status as MatchStatus,
      homeTeamScore: match.homeTeamScore,
      awayTeamScore: match.awayTeamScore,
      forfeit: match.forfeit,
    } satisfies TeamMatchHistoryDto;
  }

  /**
   * Builds the Prisma where clause from filters.
   *
   * @param filters - Team filters
   * @returns Prisma where clause
   */
  private buildWhereClause(filters: GetTeamsQueryDto): Prisma.TeamsWhereInput {
    const club = nonEmpty<Prisma.ClubsWhereInput>({
      ...buildClubOrganizationWhere(filters),
      ...(filters.clubId ? { id: filters.clubId } : {}),
      ...(filters.search ? { name: nameContains(filters.search) } : {}),
    });

    return {
      ...buildPoolScopeWhere(filters),
      ...(club ? { club } : {}),
      ...(filters.number !== undefined ? { number: filters.number } : {}),
    };
  }
}
