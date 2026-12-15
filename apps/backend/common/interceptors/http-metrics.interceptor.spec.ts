// apps/backend/common/interceptors/http-metrics.interceptor.spec.ts
import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import { lastValueFrom, of, throwError } from "rxjs";

import { HttpMetricsInterceptor } from "./http-metrics.interceptor";

function makeContext(path: string, method = "GET", statusCode = 200) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ method, path, route: { path } }),
      getResponse: () => ({ statusCode }),
    }),
  } as unknown as ExecutionContext;
}

function makeHistogram() {
  return { observe: jest.fn() };
}

function makeInterceptor() {
  const histogram = makeHistogram();
  const instance = new HttpMetricsInterceptor(histogram as never);
  return { instance, histogram };
}

const ok: CallHandler = { handle: () => of({ ok: true }) };
const fails = (error: unknown): CallHandler => ({
  handle: () => throwError(() => error),
});

describe("HttpMetricsInterceptor", () => {
  describe("successful requests", () => {
    it("records the route, method and status", async () => {
      const { instance, histogram } = makeInterceptor();

      await lastValueFrom(instance.intercept(makeContext("/api/clubs"), ok));

      expect(histogram.observe).toHaveBeenCalledWith(
        {
          method: "GET",
          route: "/api/clubs",
          status_code: "200",
        },
        expect.any(Number),
      );
      expect(histogram.observe).toHaveBeenCalledTimes(1);
    });
  });

  describe("failed requests", () => {
    // The whole point of this block: exception filters run after
    // interceptors, so res.statusCode is still 200 here. A status read off
    // the response would file every failure as a success.
    it("records a 404 from a NotFoundException, not the response's 200", async () => {
      const { instance, histogram } = makeInterceptor();

      await expect(
        lastValueFrom(
          instance.intercept(
            makeContext("/api/teams/:teamId", "GET", 200),
            fails(new NotFoundException("Team 1 not found")),
          ),
        ),
      ).rejects.toThrow(NotFoundException);

      expect(histogram.observe).toHaveBeenCalledWith(
        {
          method: "GET",
          route: "/api/teams/:teamId",
          status_code: "404",
        },
        expect.any(Number),
      );
    });

    it("records a 400 from a BadRequestException", async () => {
      const { instance, histogram } = makeInterceptor();

      await expect(
        lastValueFrom(
          instance.intercept(
            makeContext("/api/clubs", "GET", 200),
            fails(new BadRequestException()),
          ),
        ),
      ).rejects.toThrow(BadRequestException);

      expect(histogram.observe).toHaveBeenCalledWith(
        expect.objectContaining({ status_code: "400" }),
        expect.any(Number),
      );
    });

    it("records a 500 for a non-HTTP error", async () => {
      const { instance, histogram } = makeInterceptor();

      await expect(
        lastValueFrom(
          instance.intercept(
            makeContext("/api/clubs", "GET", 200),
            fails(new Error("connection lost")),
          ),
        ),
      ).rejects.toThrow("connection lost");

      expect(histogram.observe).toHaveBeenCalledWith(
        expect.objectContaining({ status_code: "500" }),
        expect.any(Number),
      );
      // The duration is recorded for failures too — an endpoint that is slow
      // *and* failing is the case you most want on the histogram.
      expect(histogram.observe).toHaveBeenCalledTimes(1);
    });
  });

  describe("the metrics endpoint itself", () => {
    it("does not count Prometheus scraping this service", async () => {
      const { instance, histogram } = makeInterceptor();

      await lastValueFrom(instance.intercept(makeContext("/metrics"), ok));

      expect(histogram.observe).not.toHaveBeenCalled();
    });

    it("still passes the scrape through untouched", async () => {
      const { instance } = makeInterceptor();

      await expect(
        lastValueFrom(instance.intercept(makeContext("/metrics"), ok)),
      ).resolves.toEqual({ ok: true });
    });
  });
});
