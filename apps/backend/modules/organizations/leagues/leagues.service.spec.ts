// apps/backend/modules/organizations/leagues/leagues.service.spec.ts
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "prisma/prisma.service";

import { LeaguesService } from "./leagues.service";

describe("LeaguesService", () => {
  let service: LeaguesService;

  const mockPrismaService = {
    client: {
      leagues: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new LeaguesService(mockPrismaService as unknown as PrismaService);
  });

  // Shared select shape — mirrors LEAGUE_SELECT in the service
  const EXPECTED_SELECT = {
    id: true,
    name: true,
    address: true,
    regionCode: true,
    regionName: true,
    committees: {
      select: {
        _count: { select: { clubs: true } },
        clubs: {
          select: { code: true },
          where: { code: { not: null } },
          take: 1,
        },
      },
    },
  };

  const mockLeagueData = (overrides = {}) => ({
    address: null,
    committees: [],
    ...overrides,
  });

  describe("findAllLeagues", () => {
    it("should return all leagues with their region", async () => {
      const mockLeagues = [
        mockLeagueData({
          id: 1,
          name: "LIGUE REGIONALE AUVERGNE-RHONE-ALPES DE BASKET-BALL",
          regionName: "Auvergne-Rhône-Alpes",
          regionCode: "ARA",
        }),
        mockLeagueData({
          id: 2,
          name: "LIGUE REGIONALE BOURGOGNE-FRANCHE-COMTE DE BASKET-BALL",
          regionName: "Bourgogne-Franche-Comté",
          regionCode: "BFC",
        }),
        mockLeagueData({
          id: 3,
          name: "LIGUE REGIONALE BRETAGNE DE BASKET-BALL",
          regionName: "Bretagne",
          regionCode: "BRE",
        }),
      ];

      mockPrismaService.client.leagues.findMany.mockResolvedValue(mockLeagues);

      const result = await service.findAllLeagues();

      expect(result[0]?.id).toBe(1);
      expect(result[0]?.name).toBe(
        "LIGUE REGIONALE AUVERGNE-RHONE-ALPES DE BASKET-BALL",
      );
      expect(result[0]?.clubCount).toBe(0);
      expect(result[0]?.committeeCount).toBe(0);
      expect(result[0]?.region).toEqual({
        name: "Auvergne-Rhône-Alpes",
        code: "ARA",
      });
      expect(result).toHaveLength(3);

      expect(mockPrismaService.client.leagues.findMany).toHaveBeenCalledWith({
        select: EXPECTED_SELECT,
        orderBy: { name: "asc" },
      });
    });

    it("should return empty array when no leagues exist", async () => {
      mockPrismaService.client.leagues.findMany.mockResolvedValue([]);

      const result = await service.findAllLeagues();

      expect(result).toEqual([]);
    });
  });

  describe("findLeagueById", () => {
    it("should return league with region when found", async () => {
      const mockLeague = mockLeagueData({
        id: 1,
        name: "LIGUE REGIONALE BRETAGNE DE BASKET-BALL",
        regionName: "Bretagne",
        regionCode: "BRE",
        committees: [
          { _count: { clubs: 0 }, clubs: [] },
          { _count: { clubs: 10 }, clubs: [{ code: "BRE0029001" }] },
          { _count: { clubs: 5 }, clubs: [{ code: "BRE0035002" }] },
        ],
      });

      mockPrismaService.client.leagues.findUnique.mockResolvedValue(mockLeague);

      const result = await service.findLeagueById(1);

      expect(result.id).toBe(1);
      expect(result.name).toBe("LIGUE REGIONALE BRETAGNE DE BASKET-BALL");
      expect(result.clubCount).toBe(15);
      expect(result.committeeCount).toBe(3);
      expect(result.region).toEqual({ name: "Bretagne", code: "BRE" });
      expect(result.ffbbUrl).toBe("https://competitions.ffbb.com/ligues/bre");

      expect(mockPrismaService.client.leagues.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        select: EXPECTED_SELECT,
      });
    });

    it("should throw NotFoundException when league not found", async () => {
      mockPrismaService.client.leagues.findUnique.mockResolvedValue(null);

      await expect(service.findLeagueById(999)).rejects.toThrow(
        NotFoundException,
      );

      await expect(service.findLeagueById(999)).rejects.toThrow(
        "League with ID 999 not found",
      );
    });
  });
});
