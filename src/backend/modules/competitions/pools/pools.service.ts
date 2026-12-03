// src/backend/modules/competitions/pools/pools.service.ts
import { Category, CompetitionLevel, MatchStatus } from "@common/constants";
import {
  computeStandings,
  countMatchdays,
  STANDING_MATCH_SELECT,
} from "@common/utils";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "prisma/prisma.service";

import { Prisma } from "../../../prisma/generated/prisma/client";
import {
  PoolResponseDto,
  RecentPoolResponseDto,
  StandingRowDto,
} from "./dto/pools.response.dto";
import { buildRecentForm } from "./recent-form";

/** Most recent pools returned by {@link PoolsService.findRecentPools}. */
const RECENT_POOLS_LIMIT = 10;

/**
 * Tie-break between pools that played the same round, most prominent first:
 * level, then category, then division (lower first), then pool id.
 */
const RECENT_POOLS_LEVEL_ORDER: readonly string[] = [
  CompetitionLevel.NATIONAL,
  CompetitionLevel.REGIONAL,
  CompetitionLevel.DEPARTMENTAL,
];
const RECENT_POOLS_CATEGORY_ORDER: readonly string[] = [
  Category.SENIORS,
  Category.U21,
  Category.U18,
  Category.U15,
  Category.U13,
  Category.U11,
];

/**
 * Position of `value` in `order`, with unknown values after every known one.
 */
const rankIn = (order: readonly string[], value: string): number => {
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
};

const POOL_SELECT = {
  id: true,
  letter: true,
  championshipId: true,
  _count: { select: { teams: true } },
} as const;

/** The fields of a team that a standings row shows. */
const STANDING_TEAM_SELECT = {
  id: true,
  number: true,
  club: { select: { name: true } },
} as const;

type PoolSelectResult = Prisma.PoolsGetPayload<{
  select: typeof POOL_SELECT;
}>;

/**
 * Service for the pools of the latest round and each pool's standings, which
 * are computed from its teams and completed matches on every request.
 */
@Injectable()
export class PoolsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Finds the pools that played the most recent completed round.
   *
   * @remarks
   * The round is the latest tip-off instant of any completed match. Thousands
   * of matches share that instant, so pools are ordered deterministically:
   * level (national first), category (seniors first, then youngest last),
   * division (lower first), then pool id. Same data, same answer.
   *
   * The categories are strings with no database order, so the candidates'
   * sort keys are fetched and sorted here; only the winners are loaded in full.
   *
   * @returns At most {@link RECENT_POOLS_LIMIT} pools, or `[]` before any match is completed
   */
  async findRecentPools(): Promise<RecentPoolResponseDto[]> {
    const latest = await this.prisma.client.matches.findFirst({
      where: { status: MatchStatus.COMPLETED },
      orderBy: { startsAt: "desc" },
      select: { startsAt: true },
    });

    if (!latest) {
      return [];
    }

    const playedAt = latest.startsAt;
    const playedInRound = { status: MatchStatus.COMPLETED, startsAt: playedAt };

    const candidates = await this.prisma.client.pools.findMany({
      where: { teams: { some: { homeMatches: { some: playedInRound } } } },
      select: {
        id: true,
        championship: {
          select: { level: true, category: true, division: true },
        },
      },
    });

    const recentIds = candidates
      .map(({ id, championship }) => ({
        id,
        sortKey: [
          rankIn(RECENT_POOLS_LEVEL_ORDER, championship.level),
          rankIn(RECENT_POOLS_CATEGORY_ORDER, championship.category),
          championship.division,
          id,
        ],
      }))
      .sort((a, b) => {
        const differing = a.sortKey.findIndex((key, i) => key !== b.sortKey[i]);
        return differing === -1
          ? 0
          : a.sortKey[differing] - b.sortKey[differing];
      })
      .slice(0, RECENT_POOLS_LIMIT)
      .map(({ id }) => id);

    const [pools, roundMatches] = await Promise.all([
      this.prisma.client.pools.findMany({
        where: { id: { in: recentIds } },
        select: POOL_SELECT,
      }),
      this.prisma.client.matches.findMany({
        where: { ...playedInRound, homeTeam: { poolId: { in: recentIds } } },
        select: { matchday: true, homeTeam: { select: { poolId: true } } },
      }),
    ]);
    const poolById = new Map(pools.map((pool) => [pool.id, pool]));
    const matchdayByPool = new Map(
      roundMatches.map((match) => [match.homeTeam.poolId, match.matchday]),
    );

    // Every id here came from a pool with a completed match at playedAt —
    // that is the filter that selected it — so both lookups always hit.
    return recentIds.map((id) => ({
      ...this.mapToDto(poolById.get(id)!),
      matchday: matchdayByPool.get(id)!,
      playedAt,
    }));
  }

  /**
   * Finds the standings of a pool, best first: by points, then point
   * difference. Every team in the pool has a row, played or not.
   *
   * @param poolId - The pool ID
   * @returns One row per team, empty for an unknown pool
   */
  async findStandings(poolId: number): Promise<StandingRowDto[]> {
    const [teams, completedMatches] = await Promise.all([
      this.prisma.client.teams.findMany({
        where: { poolId },
        select: STANDING_TEAM_SELECT,
      }),
      this.prisma.client.matches.findMany({
        where: { homeTeam: { poolId }, status: MatchStatus.COMPLETED },
        select: { id: true, ...STANDING_MATCH_SELECT },
        orderBy: { startsAt: "desc" },
      }),
    ]);
    const teamById = new Map(teams.map((team) => [team.id, team]));
    const formByTeam = buildRecentForm(completedMatches);

    return computeStandings([...teamById.keys()], completedMatches).map(
      (standing) => {
        // Every row comes from a key of this map.
        const team = teamById.get(standing.teamId)!;
        return {
          ...standing,
          teamNumber: team.number,
          clubName: team.club.name,
          form: formByTeam.get(standing.teamId) ?? [],
        } satisfies StandingRowDto;
      },
    );
  }

  private mapToDto(pool: PoolSelectResult): PoolResponseDto {
    return {
      id: pool.id,
      letter: pool.letter,
      championshipId: pool.championshipId,
      nbMatchdays: countMatchdays(pool._count.teams),
    } satisfies PoolResponseDto;
  }
}
