// apps/backend/common/utils/where.util.spec.ts
import { andWhere } from "./where.util";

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
