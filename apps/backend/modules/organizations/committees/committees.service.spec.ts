// apps/backend/modules/organizations/committees/committees.service.spec.ts
import { NotFoundException } from "@nestjs/common";
import type { PrismaService } from "prisma/prisma.service";

import { CommitteesService } from "./committees.service";

describe("CommitteesService", () => {
  let service: CommitteesService;

  const mockPrismaService = {
    client: {
      committees: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      clubs: {
        findMany: jest.fn(),
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CommitteesService(
      mockPrismaService as unknown as PrismaService,
    );
  });

  const mockCommitteeData = (overrides = {}) => ({
    address: null,
    _count: { clubs: 0 },
    clubs: [],
    ...overrides,
  });

  describe("findCommittees", () => {
    it("should return all committees with department information", async () => {
      const mockCommittees = [
        mockCommitteeData({
          id: 1,
          name: "Comité Departmental de l'Ain",
          leagueId: 1,
          departmentName: "Ain",
          departmentCode: "01",
        }),
        mockCommitteeData({
          id: 2,
          name: "Comité Departmental de l'Aisne",
          leagueId: 1,
          departmentName: "Aisne",
          departmentCode: "02",
        }),
      ];

      mockPrismaService.client.committees.findMany.mockResolvedValue(
        mockCommittees,
      );

      const result = await service.findCommittees({});

      expect(result).toHaveLength(2);
      expect(result[0]?.name).toBe("Comité Departmental de l'Ain");
      expect(result[0]?.department).toEqual({ name: "Ain", code: "01" });
    });

    it("should return empty array when no committees exist", async () => {
      mockPrismaService.client.committees.findMany.mockResolvedValue([]);

      const result = await service.findCommittees({});

      expect(result).toEqual([]);
    });
  });

  describe("findCommitteeById", () => {
    it("should return committee when found", async () => {
      const mockCommittee = mockCommitteeData({
        id: 1,
        name: "Comité Departmental de l'Ain",
        leagueId: 1,
        departmentName: "Ain",
        departmentCode: "01",
        _count: { clubs: 5 },
        clubs: [{ code: "ARA0001042" }],
      });

      mockPrismaService.client.committees.findUnique.mockResolvedValue({
        ...mockCommittee,
        league: { id: 1, regionName: "Auvergne-Rhône-Alpes" },
      });
      const clubs = [
        { id: 7, name: "AIN BASKET" },
        { id: 3, name: "BOURG BASKET" },
      ];
      mockPrismaService.client.clubs.findMany.mockResolvedValue(clubs);

      const result = await service.findCommitteeById(1);

      expect(result.id).toBe(1);
      expect(result.name).toBe("Comité Departmental de l'Ain");
      expect(result.clubCount).toBe(5);
      expect(result.department).toEqual({ name: "Ain", code: "01" });
      expect(result.league).toEqual({
        id: 1,
        region: { name: "Auvergne-Rhône-Alpes" },
      });
      expect(result.ffbbUrl).toBe(
        "https://competitions.ffbb.com/ligues/ara/comites/0001",
      );
      // Every club, unpaginated: the committee page lists them all.
      expect(result.clubs).toEqual(clubs);
    });

    it("should throw NotFoundException when committee not found", async () => {
      mockPrismaService.client.committees.findUnique.mockResolvedValue(null);
      mockPrismaService.client.clubs.findMany.mockResolvedValue([]);

      await expect(service.findCommitteeById(999)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findCommitteeById(999)).rejects.toThrow(
        "Committee with ID 999 not found",
      );
    });
  });
});
