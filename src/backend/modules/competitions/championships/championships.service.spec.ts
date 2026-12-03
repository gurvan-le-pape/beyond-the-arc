// src/backend/modules/competitions/championships/championships.service.spec.ts
import { CompetitionLevel } from "@common/constants";
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "prisma/prisma.service";

import { ChampionshipsService } from "./championships.service";

const ILLE_ET_VILAINE = {
  id: 5,
  name: "COMITE D'ILLE-ET-VILAINE DE BASKET-BALL",
  departmentName: "Ille-et-Vilaine",
  league: {
    id: 1,
    name: "LIGUE REGIONALE DE BRETAGNE DE BASKET-BALL",
    regionName: "Bretagne",
  },
};

describe("ChampionshipsService", () => {
  let service: ChampionshipsService;

  const mockPrismaService = {
    client: {
      championships: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ChampionshipsService(
      mockPrismaService as unknown as PrismaService,
    );
  });

  describe("findChampionshipById", () => {
    it.each([
      [
        "a departmental championship names its committee and league",
        CompetitionLevel.DEPARTMENTAL,
        {
          leagueId: 1,
          committeeId: 5,
          leagueName: "LIGUE REGIONALE DE BRETAGNE DE BASKET-BALL",
          committeeName: "COMITE D'ILLE-ET-VILAINE DE BASKET-BALL",
          regionName: "Bretagne",
          departmentName: "Ille-et-Vilaine",
        },
      ],
      [
        "a regional championship names its league only",
        CompetitionLevel.REGIONAL,
        {
          leagueId: 1,
          committeeId: null,
          leagueName: "LIGUE REGIONALE DE BRETAGNE DE BASKET-BALL",
          committeeName: null,
          regionName: "Bretagne",
          departmentName: null,
        },
      ],
      [
        "a national championship has no organiser",
        CompetitionLevel.NATIONAL,
        {
          leagueId: null,
          committeeId: null,
          leagueName: null,
          committeeName: null,
          regionName: null,
          departmentName: null,
        },
      ],
    ])("%s", async (_name, level, organiser) => {
      mockPrismaService.client.championships.findUnique.mockResolvedValue({
        id: 1,
        category: "U18",
        gender: "male",
        seasonYear: "2024-2025",
        level,
        division: 1,
        pools: [
          {
            id: 1,
            letter: "A",
            _count: { teams: 2 },
            teams: [{ club: { committee: ILLE_ET_VILAINE } }],
          },
        ],
      });

      await expect(service.findChampionshipById(1)).resolves.toMatchObject(
        organiser,
      );
    });

    it("has no organiser when no pool has a team yet", async () => {
      mockPrismaService.client.championships.findUnique.mockResolvedValue({
        id: 1,
        category: "U18",
        gender: "male",
        seasonYear: "2024-2025",
        level: CompetitionLevel.REGIONAL,
        division: 1,
        pools: [{ id: 1, letter: "A", _count: { teams: 0 }, teams: [] }],
      });

      await expect(service.findChampionshipById(1)).resolves.toMatchObject({
        leagueId: null,
        leagueName: null,
      });
    });

    it("should return championship when found", async () => {
      const mockPrismaChampionship = {
        id: 1,
        category: "U18",
        gender: "male",
        seasonYear: "2024-2025",
        level: CompetitionLevel.REGIONAL,
        division: 1,
        pools: [
          {
            id: 1,
            letter: "A",
            _count: { teams: 2 },
            teams: [{ club: { committee: ILLE_ET_VILAINE } }],
          },
        ],
      };

      mockPrismaService.client.championships.findUnique.mockResolvedValue(
        mockPrismaChampionship,
      );

      const result = await service.findChampionshipById(1);

      expect(result).toEqual({
        id: 1,
        category: "U18",
        gender: "male",
        seasonYear: "2024-2025",
        level: CompetitionLevel.REGIONAL,
        division: 1,
        leagueId: 1,
        committeeId: null,
        committeeName: null,
        leagueName: "LIGUE REGIONALE DE BRETAGNE DE BASKET-BALL",
        regionName: "Bretagne",
        departmentName: null,
        pools: [{ id: 1, letter: "A", nbMatchdays: 2 }],
      });

      expect(
        mockPrismaService.client.championships.findUnique,
      ).toHaveBeenCalledWith({
        where: { id: 1 },
        select: expect.objectContaining({
          id: true,
          category: true,
          // The page's pool picker shows them in this order.
          pools: expect.objectContaining({ orderBy: { letter: "asc" } }),
        }),
      });
    });

    it("should throw NotFoundException when championship not found", async () => {
      mockPrismaService.client.championships.findUnique.mockResolvedValue(null);

      await expect(service.findChampionshipById(999)).rejects.toThrow(
        new NotFoundException("Championship with ID 999 not found"),
      );
    });
  });

  describe("findChampionships", () => {
    const mockChampionship = {
      id: 1,
      category: "U18",
      gender: "male",
      seasonYear: "2024-2025",
      level: CompetitionLevel.REGIONAL,
      division: 1,
      pools: [],
    };

    it("should return paginated championships with no filters", async () => {
      mockPrismaService.client.championships.findMany.mockResolvedValue([
        mockChampionship,
      ]);
      mockPrismaService.client.championships.count.mockResolvedValue(1);

      const result = await service.findChampionships();

      expect(result).toEqual({
        items: expect.arrayContaining([
          expect.objectContaining({ id: 1, category: "U18" }),
        ]),
        total: 1,
        page: 1,
        limit: 50,
        totalPages: 1,
      });

      expect(
        mockPrismaService.client.championships.findMany,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          skip: 0,
          take: 50,
        }),
      );
    });

    it("should return empty paginated response when no results", async () => {
      mockPrismaService.client.championships.findMany.mockResolvedValue([]);
      mockPrismaService.client.championships.count.mockResolvedValue(0);

      const result = await service.findChampionships({
        level: CompetitionLevel.REGIONAL,
        leagueId: 999,
      });

      expect(result).toEqual({
        items: [],
        total: 0,
        page: 1,
        limit: 50,
        totalPages: 0,
      });
    });
  });
});
