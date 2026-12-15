// apps/backend/modules/teams/dto/teams.query.dto.spec.ts
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { GetTeamsQueryDto } from "./teams.query.dto";

// The inherited scope and pagination fields are tested in their own specs.
describe("GetTeamsQueryDto", () => {
  it("should pass validation with every own field", async () => {
    const dto = plainToInstance(GetTeamsQueryDto, {
      clubId: 1,
      division: 1,
      number: 1,
      search: "Paris",
      poolId: 1,
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("should transform string values to numbers", () => {
    const dto = plainToInstance(GetTeamsQueryDto, {
      clubId: "1",
      division: "2",
      number: "5",
      poolId: "7",
    });
    expect(dto.clubId).toBe(1);
    expect(dto.division).toBe(2);
    expect(dto.number).toBe(5);
    expect(dto.poolId).toBe(7);
  });

  it.each(["clubId", "division", "number"])(
    "should fail validation when %s is not a number",
    async (field) => {
      const dto = plainToInstance(GetTeamsQueryDto, { [field]: "abc" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === field)).toBe(true);
    },
  );

  it("should reject a pool letter where the id goes", async () => {
    const dto = plainToInstance(GetTeamsQueryDto, { poolId: "A" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "poolId")).toBe(true);
  });
});
