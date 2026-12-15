// apps/backend/modules/matches/dto/matches.query.dto.spec.ts
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { GetMatchesQueryDto } from "./matches.query.dto";

// The inherited scope and pagination fields are tested in their own specs.
describe("GetMatchesQueryDto", () => {
  it("should pass validation with every own field", async () => {
    const dto = plainToInstance(GetMatchesQueryDto, {
      division: 1,
      poolId: 1,
      matchday: 1,
      date: "2024-02-05",
      search: "Paris",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  describe("numeric fields", () => {
    it("should transform string values to numbers", () => {
      const dto = plainToInstance(GetMatchesQueryDto, {
        division: "2",
        poolId: "10",
        matchday: "4",
      });
      expect(dto.division).toBe(2);
      expect(dto.poolId).toBe(10);
      expect(dto.matchday).toBe(4);
    });

    it.each(["division", "poolId", "matchday"])(
      "should fail validation when %s is not a number",
      async (field) => {
        const dto = plainToInstance(GetMatchesQueryDto, { [field]: "abc" });
        const errors = await validate(dto);
        expect(errors.some((e) => e.property === field)).toBe(true);
      },
    );
  });

  describe("date", () => {
    it("should pass for valid YYYY-MM-DD format", async () => {
      const dto = plainToInstance(GetMatchesQueryDto, { date: "2024-02-05" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === "date")).toBe(false);
    });

    it("should fail for invalid date format", async () => {
      const dto = plainToInstance(GetMatchesQueryDto, { date: "05/02/2024" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === "date")).toBe(true);
    });

    it.each(["2026-02-30", "2025-02-29", "2026-13-01", "2026-04-31"])(
      "should fail for %s, which is not a calendar date",
      async (date) => {
        const dto = plainToInstance(GetMatchesQueryDto, { date });
        const errors = await validate(dto);
        expect(errors.some((e) => e.property === "date")).toBe(true);
      },
    );

    it("should pass for 29 February in a leap year", async () => {
      const dto = plainToInstance(GetMatchesQueryDto, { date: "2028-02-29" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === "date")).toBe(false);
    });

    it("should fail for partial date", async () => {
      const dto = plainToInstance(GetMatchesQueryDto, { date: "2024-02" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === "date")).toBe(true);
    });
  });
});
