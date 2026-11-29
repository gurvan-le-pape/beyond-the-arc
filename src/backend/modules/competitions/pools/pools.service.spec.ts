// src/backend/modules/competitions/pools/pools.service.spec.ts
import type { TestingModule } from "@nestjs/testing";
import { Test } from "@nestjs/testing";
import { LoggerModule } from "nestjs-pino";
import { PrismaService } from "prisma/prisma.service";

import { PoolsService } from "./pools.service";

/**
 * Unit tests for PoolsService.
 *
 * Tests cover:
 * - Happy path scenarios
 * - Error handling
 * - Edge cases
 * - Data transformation
 */
describe("PoolsService", () => {
  let service: PoolsService;
  let prismaService: PrismaService;

  // Mock Prisma service
  const mockPrismaService = {
    client: {
      pools: {
        findMany: jest.fn(),
      },
      matches: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
      },
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [LoggerModule.forRoot()],
      providers: [
        PoolsService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<PoolsService>(PoolsService);
    prismaService = module.get<PrismaService>(PrismaService);

    // Clear mocks before each test
    jest.clearAllMocks();
  });

  describe("findRecentPools", () => {
    const playedAt = new Date("2026-10-17T20:00:00Z");
    const round = { status: "completed", startsAt: playedAt };
    const candidate = (
      id: number,
      level: string,
      category: string,
      division: number,
    ) => ({ id, championship: { level, category, division } });
    const fullPool = (id: number) => ({
      id,
      letter: "A",
      championshipId: 1,
      _count: { teams: 2 },
    });

    /** Stubs the round, its candidates, and full rows for whichever ids are asked for. */
    const givenRound = (candidates: ReturnType<typeof candidate>[]) => {
      mockPrismaService.client.matches.findFirst.mockResolvedValue({
        startsAt: playedAt,
      });
      mockPrismaService.client.pools.findMany.mockImplementation(
        (args: { where: { id?: { in: number[] } } }) =>
          Promise.resolve(
            args.where.id
              ? // Reversed, so the result order cannot leak from the query's
                [...args.where.id.in].reverse().map(fullPool)
              : candidates,
          ),
      );
      mockPrismaService.client.matches.findMany.mockImplementation(
        (args: { where: { homeTeam: { poolId: { in: number[] } } } }) =>
          Promise.resolve(
            args.where.homeTeam.poolId.in.map((poolId) => ({
              homeTeam: { poolId },
              matchday: 4,
            })),
          ),
      );
    };

    it("returns an empty array before any match is completed", async () => {
      mockPrismaService.client.matches.findFirst.mockResolvedValue(null);

      const result = await service.findRecentPools();

      expect(result).toEqual([]);
      expect(mockPrismaService.client.pools.findMany).not.toHaveBeenCalled();
    });

    it("takes candidates from pools with a completed match at the latest tip-off", async () => {
      givenRound([]);

      await service.findRecentPools();

      expect(mockPrismaService.client.matches.findFirst).toHaveBeenCalledWith({
        where: { status: "completed" },
        orderBy: { startsAt: "desc" },
        select: { startsAt: true },
      });
      expect(
        mockPrismaService.client.pools.findMany.mock.calls[0][0].where,
      ).toEqual({ teams: { some: { homeMatches: { some: round } } } });
    });

    it("orders by level, then category with seniors first, then division, then pool id", async () => {
      givenRound([
        candidate(1, "departmental", "Seniors", 1),
        candidate(2, "regional", "U13", 1),
        candidate(3, "regional", "Seniors", 2),
        candidate(4, "regional", "U21", 1),
        candidate(9, "regional", "Seniors", 1),
        candidate(8, "regional", "Seniors", 1),
      ]);

      const result = await service.findRecentPools();

      expect(result.map((pool) => pool.id)).toEqual([8, 9, 3, 4, 2, 1]);
    });

    it("returns at most ten pools", async () => {
      givenRound(
        Array.from({ length: 12 }, (_, i) =>
          candidate(i + 1, "regional", "Seniors", 1),
        ),
      );

      const result = await service.findRecentPools();

      expect(result.map((pool) => pool.id)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
    });

    it("attaches each pool's matchday in the round and the round's tip-off", async () => {
      givenRound([candidate(5985, "regional", "Seniors", 1)]);

      const result = await service.findRecentPools();

      expect(mockPrismaService.client.matches.findMany).toHaveBeenCalledWith({
        where: { ...round, homeTeam: { poolId: { in: [5985] } } },
        select: { matchday: true, homeTeam: { select: { poolId: true } } },
      });
      expect(result).toEqual([
        {
          id: 5985,
          letter: "A",
          championshipId: 1,
          nbMatchdays: 2,
          matchday: 4,
          playedAt,
        },
      ]);
    });
  });
});

describe("PoolsService.findStandings", () => {
  const team = (id: number, number = 1, name = "AS Monaco Basket") => ({
    id,
    number,
    club: { name },
  });
  const match = (
    id: number,
    homeTeamId: number,
    awayTeamId: number,
    homeTeamScore: number,
    awayTeamScore: number,
  ) => ({
    id,
    homeTeamId,
    awayTeamId,
    homeTeamScore,
    awayTeamScore,
    forfeit: false,
  });

  const prisma = {
    client: {
      teams: { findMany: jest.fn() },
      matches: { findMany: jest.fn() },
    },
  };
  const service = new PoolsService(prisma as unknown as PrismaService);

  beforeEach(() => {
    prisma.client.teams.findMany.mockResolvedValue([]);
    prisma.client.matches.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it("reads the pool's teams and its completed matches, newest first", async () => {
    await service.findStandings(10);

    expect(prisma.client.teams.findMany).toHaveBeenCalledWith({
      where: { poolId: 10 },
      select: expect.any(Object),
    });
    expect(prisma.client.matches.findMany).toHaveBeenCalledWith({
      where: { homeTeam: { poolId: 10 }, status: "completed" },
      select: expect.any(Object),
      orderBy: { startsAt: "desc" },
    });
  });

  it("ranks the teams and names each one", async () => {
    prisma.client.teams.findMany.mockResolvedValue([
      team(5, 2, "BCM Gravelines"),
      team(6, 1, "AS Monaco Basket"),
    ]);
    prisma.client.matches.findMany.mockResolvedValue([match(1, 6, 5, 80, 70)]);

    const result = await service.findStandings(10);

    expect(result).toMatchObject([
      {
        teamId: 6,
        rank: 1,
        teamNumber: 1,
        clubName: "AS Monaco Basket",
        points: 2,
      },
      {
        teamId: 5,
        rank: 2,
        teamNumber: 2,
        clubName: "BCM Gravelines",
        points: 1,
      },
    ]);
  });

  it("gives a team that has not played a row at the bottom", async () => {
    prisma.client.teams.findMany.mockResolvedValue([team(5), team(6), team(7)]);
    prisma.client.matches.findMany.mockResolvedValue([match(1, 5, 6, 80, 70)]);

    const result = await service.findStandings(10);

    expect(result[2]).toMatchObject({
      teamId: 7,
      rank: 3,
      gamesPlayed: 0,
      points: 0,
      form: [],
    });
  });

  it("gives each team its form from the pool's completed matches", async () => {
    prisma.client.teams.findMany.mockResolvedValue([team(5), team(6)]);
    // Newest first: team 5 beat team 6, after losing to it.
    prisma.client.matches.findMany.mockResolvedValue([
      match(2, 5, 6, 80, 70),
      match(1, 6, 5, 75, 74),
    ]);

    const result = await service.findStandings(10);

    expect(result.map((entry) => entry.form)).toEqual([
      [
        { matchId: 1, result: "L" },
        { matchId: 2, result: "W" },
      ],
      [
        { matchId: 1, result: "W" },
        { matchId: 2, result: "L" },
      ],
    ]);
  });

  it("returns an empty array for a pool with no teams", async () => {
    await expect(service.findStandings(999)).resolves.toEqual([]);
  });

  it("propagates database errors", async () => {
    const dbError = new Error("Database connection failed");
    prisma.client.teams.findMany.mockRejectedValue(dbError);

    await expect(service.findStandings(1)).rejects.toThrow(dbError);
  });
});
