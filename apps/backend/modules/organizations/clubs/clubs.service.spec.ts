// apps/backend/modules/organizations/clubs/clubs.service.spec.ts
/**
 * clubs.service.spec.ts
 * Unit tests for ClubsService.
 *
 * Tests business logic and error handling for all public methods.
 * Mocks PrismaService to isolate service logic.
 */

import { CompetitionLevel } from "@common/constants";
import type { MatchesService } from "@modules/matches/matches.service";
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "prisma/prisma.service";

import { ClubsService } from "./clubs.service";

type MockedPrismaService = {
  client: {
    clubs: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      groupBy: jest.Mock;
      count: jest.Mock;
    };
    committees: {
      findMany: jest.Mock;
    };
    leagues: {
      findMany: jest.Mock;
    };
    teams: {
      findMany: jest.Mock;
    };
    matches: {
      findMany: jest.Mock;
    };
  };
};

describe("ClubsService", () => {
  let service: ClubsService;
  let prisma: MockedPrismaService;

  beforeEach(() => {
    prisma = {
      client: {
        clubs: {
          findMany: jest.fn(),
          findUnique: jest.fn(),
          groupBy: jest.fn(),
          count: jest.fn(),
        },
        committees: {
          findMany: jest.fn(),
        },
        leagues: {
          findMany: jest.fn(),
        },
        teams: {
          findMany: jest.fn(),
        },
        matches: {
          findMany: jest.fn(),
        },
      },
    };

    service = new ClubsService(
      prisma as unknown as PrismaService,
      {} as MatchesService,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ============================================================================
  // getClubCountsByRegion
  // ============================================================================
  // ============================================================================
  // getClubCountsByDepartment
  // ============================================================================
  // ============================================================================
  // findClubsByFilters
  // ============================================================================
  describe("findClubsByFilters", () => {
    const mockClub = {
      id: 1,
      name: "AS Monaco Basket",
      city: "Monaco",
      zipCode: "98000",
      latitude: { toNumber: () => 43.7384 } as any,
      longitude: { toNumber: () => 7.4246 } as any,
      committeeId: 1,
      committee: { leagueId: 5 },
    };

    beforeEach(() => {
      prisma.client.clubs.findMany.mockResolvedValue([mockClub]);
      prisma.client.clubs.count.mockResolvedValue(1);
    });

    it("should return paginated response when no filters provided", async () => {
      const result = await service.findClubsByFilters({});

      expect(result).toEqual({
        items: [
          {
            id: 1,
            name: "AS Monaco Basket",
            city: "Monaco",
            zipCode: "98000",
            latitude: 43.7384,
            longitude: 7.4246,
            committeeId: 1,
            leagueId: 5,
          },
        ],
        total: 1,
        page: 1,
        limit: 50,
        totalPages: 1,
      });
    });

    it("should return empty items when no clubs match", async () => {
      prisma.client.clubs.findMany.mockResolvedValue([]);
      prisma.client.clubs.count.mockResolvedValue(0);

      const result = await service.findClubsByFilters({
        level: CompetitionLevel.NATIONAL,
      });

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(0);
    });

    it("should handle null latitude and longitude", async () => {
      prisma.client.clubs.findMany.mockResolvedValue([
        { ...mockClub, latitude: null, longitude: null },
      ]);

      const result = await service.findClubsByFilters({});

      expect(result.items[0]?.latitude).toBeNull();
      expect(result.items[0]?.longitude).toBeNull();
    });
  });

  // ============================================================================
  // findClubById
  // ============================================================================
  describe("findClubById", () => {
    const mockPrismaClub = {
      id: 1,
      name: "AS Monaco Basket",
      city: "Monaco",
      zipCode: "98000",
      address: "1 Avenue des Papalins",
      code: "SUD0013011",
      committee: { id: 13, departmentName: "Bouches-du-Rhône" },
      teams: [
        {
          id: 1,
          number: 1,
          poolId: 10,
          pool: {
            id: 10,
            letter: "A",
            championship: {
              id: 1,
              category: "U18",
              gender: "male",
              level: "regional",
              division: 1,
            },
          },
        },
      ],
    };

    it("should return the club's teams and their pools, without ranks", async () => {
      prisma.client.clubs.findUnique.mockResolvedValue(mockPrismaClub);

      const result = await service.findClubById(1);

      expect(result).toMatchObject({
        id: 1,
        name: "AS Monaco Basket",
        committee: { id: 13, department: { name: "Bouches-du-Rhône" } },
        ffbbUrl:
          "https://competitions.ffbb.com/ligues/sud/comites/0013/clubs/sud0013011",
      });
      expect(result.teams[0]).not.toHaveProperty("standing");
      expect(prisma.client.matches.findMany).not.toHaveBeenCalled();
    });

    it("should handle club with null fields", async () => {
      prisma.client.clubs.findUnique.mockResolvedValue({
        ...mockPrismaClub,
        address: null,
        code: null,
        teams: [],
      });

      const result = await service.findClubById(1);

      expect(result.address).toBeNull();
      expect(result.ffbbUrl).toBeNull();
    });

    // Contact details are FFBB's to publish; they are not read at all, so
    // nothing downstream can return them by accident.
    it("neither selects nor returns contact details", async () => {
      prisma.client.clubs.findUnique.mockResolvedValue({
        ...mockPrismaClub,
        teams: [],
      });

      const result = await service.findClubById(1);

      const { select } = prisma.client.clubs.findUnique.mock.calls[0][0];
      for (const field of ["phone", "email", "president"]) {
        expect(select).not.toHaveProperty(field);
        expect(result).not.toHaveProperty(field);
      }
    });

    it("should throw NotFoundException when club does not exist", async () => {
      prisma.client.clubs.findUnique.mockResolvedValue(null);

      await expect(service.findClubById(999)).rejects.toThrow(
        new NotFoundException("Club with ID 999 not found"),
      );
    });
  });

  // ============================================================================
  // findTeamStandings
  // ============================================================================
  describe("findTeamStandings", () => {
    let findLiveResults: jest.Mock;

    /** The club's teams, then the pools' teams, as the two queries read them. */
    const readsTeams = (
      clubTeams: { id: number; poolId: number }[],
      poolTeams: { id: number; poolId: number }[],
    ) =>
      prisma.client.teams.findMany
        .mockResolvedValueOnce(clubTeams)
        .mockResolvedValueOnce(poolTeams);

    /** The teams of pool 10. */
    const poolTeams = (...ids: number[]) =>
      ids.map((id) => ({ id, poolId: 10 }));

    /** A completed match of pool 10. */
    const poolMatch = (
      homeTeamId: number,
      awayTeamId: number,
      homeTeamScore: number,
      awayTeamScore: number,
    ) => ({
      homeTeam: { poolId: 10 },
      homeTeamId,
      awayTeamId,
      homeTeamScore,
      awayTeamScore,
      forfeit: false,
    });

    beforeEach(() => {
      findLiveResults = jest.fn().mockResolvedValue([]);
      service = new ClubsService(
        prisma as unknown as PrismaService,
        {
          findLiveResults,
        } as unknown as MatchesService,
      );
    });

    it("should rank the team within its pool and report the pool size", async () => {
      readsTeams([{ id: 1, poolId: 10 }], poolTeams(1, 2, 3, 4));
      prisma.client.matches.findMany.mockResolvedValue([
        poolMatch(2, 3, 90, 60),
        poolMatch(2, 4, 90, 60),
        poolMatch(1, 4, 80, 70),
        poolMatch(3, 1, 75, 70),
      ]);

      // Behind team 2 on points, ahead of team 3 on point difference.
      expect(await service.findTeamStandings(1)).toEqual([
        {
          teamId: 1,
          rank: 2,
          officialRank: 2,
          isPlaying: false,
          poolSize: 4,
          points: 3,
          gamesPlayed: 2,
          gamesWon: 1,
          gamesLost: 1,
          gamesForfeited: 0,
          pointDifference: 5,
          poolId: 10,
        },
      ]);
    });

    it("should share a rank between tied teams, like the pool standings", async () => {
      readsTeams([{ id: 1, poolId: 10 }], poolTeams(1, 2, 3, 4));
      prisma.client.matches.findMany.mockResolvedValue([
        poolMatch(2, 3, 80, 70),
        poolMatch(1, 4, 80, 70),
      ]);

      const [row] = await service.findTeamStandings(1);

      expect(row?.rank).toBe(1);
    });

    it("should read every pool of the club in one query each", async () => {
      readsTeams(
        [
          { id: 1, poolId: 10 },
          { id: 2, poolId: 11 },
          { id: 3, poolId: 10 },
        ],
        [
          { id: 1, poolId: 10 },
          { id: 2, poolId: 11 },
          { id: 3, poolId: 10 },
        ],
      );
      prisma.client.matches.findMany.mockResolvedValue([]);

      await service.findTeamStandings(1);

      // The output is filtered by pool in memory, so only these arguments
      // show the queries read the club's pools and not the whole league.
      expect(prisma.client.teams.findMany).toHaveBeenNthCalledWith(2, {
        where: { poolId: { in: [10, 11] } },
        select: expect.any(Object),
      });
      expect(prisma.client.matches.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.client.matches.findMany).toHaveBeenCalledWith({
        where: { homeTeam: { poolId: { in: [10, 11] } }, status: "completed" },
        select: expect.any(Object),
      });
      expect(findLiveResults).toHaveBeenCalledWith([10, 11]);
    });

    it("should keep only the club's teams and not count another pool's matches", async () => {
      readsTeams([{ id: 1, poolId: 10 }], poolTeams(1, 2));
      prisma.client.matches.findMany.mockResolvedValue([
        poolMatch(1, 2, 80, 70),
        { ...poolMatch(1, 2, 80, 70), homeTeam: { poolId: 11 } },
      ]);

      const rows = await service.findTeamStandings(1);

      expect(rows).toHaveLength(1);
      expect(rows[0]?.gamesPlayed).toBe(1);
    });

    it("should give no rows for a club with no teams", async () => {
      prisma.client.teams.findMany.mockResolvedValueOnce([]);

      expect(await service.findTeamStandings(1)).toEqual([]);
      expect(prisma.client.teams.findMany).toHaveBeenCalledTimes(1);
      expect(findLiveResults).not.toHaveBeenCalled();
    });
  });
});
