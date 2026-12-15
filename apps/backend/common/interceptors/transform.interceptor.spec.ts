// apps/backend/common/interceptors/transform.interceptor.spec.ts
import { METRICS_PATH } from "@common/constants";
import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { firstValueFrom, of } from "rxjs";

import { TransformInterceptor } from "./transform.interceptor";

function contextFor(path: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ path }) }),
  } as unknown as ExecutionContext;
}

function handlerReturning(value: unknown): CallHandler {
  return { handle: () => of(value) };
}

describe("TransformInterceptor", () => {
  const interceptor = new TransformInterceptor<unknown>();

  it.each([
    ["an object", { id: 1, name: "Test" }],
    ["an array", [1, 2, 3]],
    ["a page", { items: [1], total: 10, page: 1, limit: 1, totalPages: 10 }],
  ])("wraps %s under data and adds nothing else", async (_, value) => {
    const body = await firstValueFrom(
      interceptor.intercept(contextFor("/api/test"), handlerReturning(value)),
    );

    expect(body).toEqual({ data: value });
  });

  it("leaves the metrics body as it is", async () => {
    const text = "# HELP up 1";

    const body = await firstValueFrom(
      interceptor.intercept(contextFor(METRICS_PATH), handlerReturning(text)),
    );

    expect(body).toBe(text);
  });
});
