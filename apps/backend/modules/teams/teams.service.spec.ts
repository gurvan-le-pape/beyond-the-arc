// apps/backend/modules/teams/teams.service.spec.ts
import type { MatchesService } from "@modules/matches/matches.service";
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "prisma/prisma.service";

import { TeamsService } from "./teams.service";

describe("TeamsService", () => {
  let service: TeamsService;

  const mockPrismaService = {
    client: {
      teams: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
      },
      pools: {
        findMany: jest.fn(),
      },
      championships: {
        findMany: jest.fn(),
      },
      matches: {
        findMany: jest.fn(),
      },
      players: {
        findMany: jest.fn(),
      },
    },
  };

  /** A box-score line as the scheduler stores it. */
  const storedLine = (points: number) => ({
    points,
    fouls: 2,
    three_points_made: 2,
    three_points_attempted: 5,
    two_points_int_made: 3,
    two_points_int_attempted: 6,
    two_points_ext_made: 1,
    two_points_ext_attempted: 3,
    free_throws_made: 4,
    free_throws_attempted: 5,
    assists: 7,
    turnovers: 3,
    rebounds_offensive: 3,
    rebounds_defensive: 5,
    steals: 2,
    blocks: 1,
    playtime_intervals: [[0, 600]],
  });

  // No match in these fixtures is live, so nothing is scored.
  const mockMatchesService = {
    liveScores: jest.fn().mockResolvedValue(new Map()),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TeamsService(
      mockPrismaService as unknown as PrismaService,
      mockMatchesService as unknown as MatchesService,
    );
  });

  describe("findTeams", () => {
    it("should return paginated teams with metadata", async () => {
      const mockTeams = [
        {
          id: 1,
          number: 1,
          clubId: 1,
          poolId: 1,
          club: {
            id: 1,
            name: "Club 1",
            committee: {
              id: 1,
              name: "Committee 1",
              league: {
                id: 1,
                name: "League 1",
              },
            },
          },
          pool: {
            id: 1,
            letter: "A",
            championship: {
              id: 1,
              seasonYear: "2025-2026",
              category: "U18",
              gender: "M",
              level: "departmental",
              division: 1,
            },
          },
        },
      ];

      mockPrismaService.client.teams.findMany.mockResolvedValueOnce(mockTeams);
      mockPrismaService.client.teams.count.mockResolvedValue(1);

      const result = await service.findTeams({
        page: 1,
        limit: 50,
        clubId: 1,
      });

      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.id).toBe(1);
      // Prisma's relation counts are not part of the response, nor queried.
      expect(result.items[0]).not.toHaveProperty("_count");
      expect(
        mockPrismaService.client.teams.findMany.mock.calls[0][0].select,
      ).not.toHaveProperty("_count");
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(50);
      expect(result.totalPages).toBe(1);
    });
  });

  describe("findTeamById", () => {
    it("should return team when found", async () => {
      const mockTeam = {
        id: 1,
        number: 1,
        clubId: 1,
        poolId: 1,
        club: {
          id: 1,
          name: "Club 1",
          committee: {
            id: 1,
            name: "Committee 1",
            league: {
              id: 1,
              name: "League 1",
            },
          },
        },
        pool: {
          id: 1,
          letter: "A",
          championship: {
            id: 1,
            seasonYear: "2025-2026",
            category: "U18",
            gender: "M",
            level: "departmental",
            division: 1,
          },
        },
        players: [],
      };

      mockPrismaService.client.teams.findUnique.mockResolvedValue(mockTeam);
      mockPrismaService.client.matches.findMany.mockResolvedValue([]);

      const result = await service.findTeamById(1);

      expect(result.id).toBe(1);
      expect(result.players).toEqual([]);
      expect(result).not.toHaveProperty("_count");
      expect(mockPrismaService.client.teams.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        select: expect.any(Object),
      });
    });

    it("sums each player's box-score lines into their season stats", async () => {
      mockPrismaService.client.teams.findUnique.mockResolvedValue({
        id: 1,
        number: 1,
        clubId: 1,
        poolId: 1,
        club: {
          id: 1,
          name: "Club 1",
          committee: { id: 1, name: "C", league: { id: 1, name: "L" } },
        },
        pool: {
          id: 1,
          letter: "A",
          championship: {
            id: 1,
            seasonYear: "2025-2026",
            category: "U18",
            gender: "M",
            level: "departmental",
            division: 1,
          },
        },
        players: [
          { id: 1, name: "Scorer", number: 4, position: "PG", teamId: 1 },
          { id: 2, name: "Bench", number: 5, position: "C", teamId: 1 },
        ],
      });
      // Player 9 is an opponent: their line is in the box score too.
      mockPrismaService.client.matches.findMany.mockResolvedValue([
        { id: 10, boxScore: { "1": storedLine(12), "9": storedLine(30) } },
        { id: 11, boxScore: { "1": storedLine(8) } },
      ]);

      const result = await service.findTeamById(1);

      expect(
        result.players.map((p) => [
          p.id,
          p.seasonStats.gamesPlayed,
          p.seasonStats.points,
        ]),
      ).toEqual([
        [1, 2, 20],
        [2, 0, 0],
      ]);
      // The team's season comes from the same lines, without the opponent's.
      expect(result.seasonStats).toMatchObject({
        gamesPlayed: 2,
        points: 20,
        pointsPerGame: 10,
        players: 1,
      });
    });

    it("fails loudly on a malformed box score", async () => {
      mockPrismaService.client.teams.findUnique.mockResolvedValue({
        id: 1,
        players: [],
      });
      mockPrismaService.client.matches.findMany.mockResolvedValue([
        { id: 10, boxScore: { "1": { points: 3 } } },
      ]);

      await expect(service.findTeamById(1)).rejects.toThrow(
        "match 10, player 1",
      );
    });

    it("should throw NotFoundException when team not found", async () => {
      mockPrismaService.client.teams.findUnique.mockResolvedValue(null);

      await expect(service.findTeamById(999)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findTeamById(999)).rejects.toThrow(
        "Team with ID 999 not found",
      );
    });
  });

  describe("findTeamMatchHistory", () => {
    it("should return match history for a team", async () => {
      const mockMatches = [
        {
          id: 1,
          date: new Date("2024-02-05"),
          homeTeam: { id: 1, number: 1, club: { id: 1, name: "Club A" } },
          awayTeam: { id: 2, number: 1, club: { id: 2, name: "Club B" } },
          status: "completed",
          homeTeamScore: 85,
          awayTeamScore: 72,
          forfeit: false,
        },
      ];

      mockPrismaService.client.matches.findMany.mockResolvedValue(mockMatches);

      const result = await service.findTeamMatchHistory(1);

      expect(result).toHaveLength(1);
      expect(result[0]?.id).toBe(1);
      expect(result[0]?.status).toBe("completed");
      expect(result[0]?.forfeit).toBe(false);
      expect(result).not.toHaveProperty("seasonStats");
    });

    it("should return an empty history when no matches found", async () => {
      mockPrismaService.client.matches.findMany.mockResolvedValue([]);

      const result = await service.findTeamMatchHistory(1);

      expect(result).toEqual([]);
    });
  });

  describe("mapToDto", () => {
    it("should map pool when present", async () => {
      mockPrismaService.client.teams.findMany.mockResolvedValue([
        {
          id: 1,
          number: 1,
          clubId: 1,
          poolId: 1,
          club: {
            id: 1,
            name: "Club A",
            committee: {
              id: 1,
              name: "Committee A",
              league: { id: 1, name: "League A" },
            },
          },
          pool: {
            id: 1,
            letter: "A",
            championship: {
              id: 1,
              seasonYear: "2025-2026",
              category: "U18",
              gender: "male",
              name: "Champ A",
              level: "regional",
              division: 1,
            },
          },
        },
      ]);
      mockPrismaService.client.teams.count.mockResolvedValue(1);

      const result = await service.findTeams({});

      expect(result.items[0]?.pool).not.toBeNull();
      expect(result.items[0]?.pool?.letter).toBe("A");
      expect(result.items[0]?.pool?.championship.level).toBe("regional");
    });

    it("takes a team's season, category and gender from its championship", async () => {
      // Every value differs from the other fixtures, so a field read from the
      // wrong place, or two fields swapped, cannot match by accident.
      const team = {
        id: 9,
        number: 2,
        clubId: 3,
        poolId: 4,
        club: {
          id: 3,
          name: "Club C",
          committee: {
            id: 5,
            name: "Committee C",
            league: { id: 6, name: "League C" },
          },
        },
        pool: {
          id: 4,
          letter: "B",
          championship: {
            id: 7,
            seasonYear: "2026-2027",
            category: "U15",
            gender: "female",
            level: "departmental",
            division: 2,
          },
        },
        players: [],
      };
      const fromChampionship = {
        seasonYear: "2026-2027",
        category: "U15",
        gender: "female",
      };
      mockPrismaService.client.teams.findMany.mockResolvedValue([team]);
      mockPrismaService.client.teams.count.mockResolvedValue(1);
      mockPrismaService.client.teams.findUnique.mockResolvedValue(team);
      mockPrismaService.client.matches.findMany.mockResolvedValue([]);

      const list = await service.findTeams({});
      const detail = await service.findTeamById(9);

      expect(list.items[0]).toMatchObject(fromChampionship);
      expect(detail).toMatchObject(fromChampionship);
    });
  });
});
