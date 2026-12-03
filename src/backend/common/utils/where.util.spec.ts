// src/backend/common/utils/where.util.spec.ts
import { Category, CompetitionLevel, Gender } from "@common/constants";

import {
  andWhere,
  buildChampionshipWhere,
  buildClubOrganizationWhere,
  buildPoolScopeWhere,
  nonEmpty,
} from "./where.util";

describe("buildClubOrganizationWhere", () => {
  it("should return undefined when no organization filter is provided", () => {
    expect(buildClubOrganizationWhere()).toBeUndefined();
    expect(buildClubOrganizationWhere({})).toBeUndefined();
  });

  it("should filter by committeeId directly", () => {
    expect(buildClubOrganizationWhere({ committeeId: 3 })).toEqual({
      committeeId: 3,
    });
  });

  it("should filter by leagueId through the committee relation", () => {
    expect(buildClubOrganizationWhere({ leagueId: 4 })).toEqual({
      committee: { leagueId: 4 },
    });
  });

  it("should combine committeeId and leagueId as AND", () => {
    expect(buildClubOrganizationWhere({ committeeId: 3, leagueId: 4 })).toEqual(
      {
        committeeId: 3,
        committee: { leagueId: 4 },
      },
    );
  });
});

describe("andWhere", () => {
  it("should return undefined when every fragment is missing or empty", () => {
    expect(andWhere()).toBeUndefined();
    expect(andWhere(undefined, {}, undefined)).toBeUndefined();
  });

  it("should return a single fragment as-is", () => {
    expect(andWhere({ OR: [{ a: 1 }] }, undefined)).toEqual({
      OR: [{ a: 1 }],
    });
  });

  it("should AND-compose multiple fragments instead of merging keys", () => {
    expect(andWhere({ OR: [{ a: 1 }] }, { OR: [{ b: 2 }] })).toEqual({
      AND: [{ OR: [{ a: 1 }] }, { OR: [{ b: 2 }] }],
    });
  });
});

describe("nonEmpty", () => {
  it("returns a where naming a filter", () => {
    const where = { committeeId: 7 };
    expect(nonEmpty(where)).toBe(where);
  });

  it("is undefined for an empty where", () => {
    expect(nonEmpty({})).toBeUndefined();
  });
});

describe("buildChampionshipWhere", () => {
  it("returns undefined when no filter is provided", () => {
    expect(buildChampionshipWhere({})).toBeUndefined();
  });

  it("keeps only the filters that are provided", () => {
    expect(
      buildChampionshipWhere({ level: CompetitionLevel.REGIONAL }),
    ).toStrictEqual({ level: CompetitionLevel.REGIONAL });
  });

  it("combines every championship filter", () => {
    expect(
      buildChampionshipWhere({
        level: CompetitionLevel.REGIONAL,
        division: 2,
        category: Category.U18,
        gender: Gender.MALE,
      }),
    ).toStrictEqual({
      level: CompetitionLevel.REGIONAL,
      division: 2,
      category: Category.U18,
      gender: Gender.MALE,
    });
  });

  it("ignores fields that are not championship filters", () => {
    const filters = { division: 1, poolId: 9, search: "bas" };

    expect(buildChampionshipWhere(filters)).toStrictEqual({ division: 1 });
  });
});

describe("buildPoolScopeWhere", () => {
  it("scopes to the pool alone when poolId is given", () => {
    expect(
      buildPoolScopeWhere({ poolId: 11, level: CompetitionLevel.REGIONAL }),
    ).toEqual({ poolId: 11 });
  });

  it("scopes to the championship's pools otherwise", () => {
    expect(buildPoolScopeWhere({ gender: Gender.FEMALE })).toEqual({
      pool: { championship: { gender: Gender.FEMALE } },
    });
  });

  it("is undefined with neither", () => {
    expect(buildPoolScopeWhere({})).toBeUndefined();
  });
});
