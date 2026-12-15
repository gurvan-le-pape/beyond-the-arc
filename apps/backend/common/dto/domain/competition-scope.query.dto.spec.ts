// apps/backend/common/dto/domain/competition-scope.query.dto.spec.ts
import { Category, CompetitionLevel, Gender } from "@common/constants";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CompetitionScopeQueryDto } from "./competition-scope.query.dto";

/**
 * The scope fields the matches, teams and players queries inherit. Their own
 * specs test only the fields they add; pagination has its own spec.
 */
async function failsOn(query: object): Promise<string[]> {
  const errors = await validate(
    plainToInstance(CompetitionScopeQueryDto, query),
  );
  return errors.map((error) => error.property);
}

describe("CompetitionScopeQueryDto", () => {
  it("accepts no field at all", async () => {
    expect(await failsOn({})).toEqual([]);
  });

  it("accepts every scope field together", async () => {
    expect(
      await failsOn({
        level: CompetitionLevel.REGIONAL,
        committeeId: 1,
        leagueId: 1,
        category: Category.U18,
        gender: Gender.MALE,
      }),
    ).toEqual([]);
  });

  it.each(Object.values(CompetitionLevel))(
    "accepts level %s",
    async (level) => {
      expect(await failsOn({ level })).toEqual([]);
    },
  );

  it.each([
    ["level", "invalid_level"],
    ["category", "U99"],
    ["gender", "other"],
  ])("rejects an unknown %s", async (field, value) => {
    expect(await failsOn({ [field]: value })).toEqual([field]);
  });

  it.each(["committeeId", "leagueId"])(
    "turns a %s string into a number",
    (field) => {
      const dto = plainToInstance(CompetitionScopeQueryDto, { [field]: "4" });
      expect(dto[field as keyof CompetitionScopeQueryDto]).toBe(4);
    },
  );

  it.each([
    ["committeeId", "abc"],
    ["committeeId", "0"],
    ["leagueId", "abc"],
    ["leagueId", "1.5"],
  ])("rejects %s=%s", async (field, value) => {
    expect(await failsOn({ [field]: value })).toEqual([field]);
  });
});
