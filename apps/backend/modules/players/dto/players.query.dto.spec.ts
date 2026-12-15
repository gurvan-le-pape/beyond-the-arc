// apps/backend/modules/players/dto/players.query.dto.spec.ts
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { GetPlayersQueryDto } from "./players.query.dto";

// The inherited scope and pagination fields are tested in their own specs.
describe("GetPlayersQueryDto", () => {
  it("should pass validation with every own field", async () => {
    const dto = plainToInstance(GetPlayersQueryDto, {
      clubId: 1,
      teamNumber: 1,
      number: 10,
      search: "John",
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("should transform string values to numbers", () => {
    const dto = plainToInstance(GetPlayersQueryDto, {
      clubId: "1",
      teamNumber: "3",
      number: "10",
    });
    expect(dto.clubId).toBe(1);
    expect(dto.teamNumber).toBe(3);
    expect(dto.number).toBe(10);
  });

  it.each(["clubId", "teamNumber", "number"])(
    "should fail validation when %s is not a number",
    async (field) => {
      const dto = plainToInstance(GetPlayersQueryDto, { [field]: "abc" });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === field)).toBe(true);
    },
  );
});
