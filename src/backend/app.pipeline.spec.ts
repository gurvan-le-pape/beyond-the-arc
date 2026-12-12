// src/backend/app.pipeline.spec.ts
import type { Server } from "node:http";

import { METRICS_PATH } from "@common/constants";
import { configureApp } from "@common/utils";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import type {
  DynamicModule,
  INestApplication,
  ValueProvider,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Cache } from "cache-manager";
import { LoggerModule, type Params, PARAMS_PROVIDER_TOKEN } from "nestjs-pino";
import { PrismaService } from "prisma/prisma.service";
import request from "supertest";

import { AppModule } from "./app.module";

/**
 * The logger options AppModule registers, with the request logger silenced.
 *
 * Replacing the options outright would also drop what they wire into every
 * request — the response's `x-request-id` among them — so this suite would
 * no longer run the production pipeline it exists to check.
 *
 * @returns AppModule's own `LoggerModule.forRoot` options, at level silent
 */
function silencedLoggerParams(): Params {
  const imports = Reflect.getMetadata("imports", AppModule) as unknown[];
  const logger = imports.find(
    (m): m is DynamicModule => (m as DynamicModule).module === LoggerModule,
  );
  const provider = logger?.providers?.find(
    (p): p is ValueProvider<Params> =>
      (p as ValueProvider).provide === PARAMS_PROVIDER_TOKEN,
  );
  if (!provider) throw new Error("AppModule registers no LoggerModule.forRoot");
  const params = provider.useValue;
  return {
    ...params,
    pinoHttp: {
      ...(params.pinoHttp as object),
      level: "silent",
      transport: undefined,
    },
  };
}

/**
 * The one test tier that composes the application instead of a unit of it.
 *
 * Every other spec here exercises a controller, a service, an interceptor or a
 * filter on its own. The properties below belong to none of them individually
 * — they only exist once the global prefix, the `ValidationPipe`, the route
 * cache, the envelope interceptor and the exception filter are stacked in one
 * order around one route. A unit test cannot state them; this tier does.
 *
 * The seam is `PrismaService`, and nothing below it: no database, no fixtures,
 * no migrations. Everything above it is the real wiring, including the module
 * graph, so this also fails if a provider stops resolving.
 */
describe("HTTP pipeline (composed)", () => {
  let app: INestApplication;
  let server: Server;
  let cache: Cache;

  /**
   * Shaped to `LEAGUE_SELECT` in `leagues.service.ts`, which is what the
   * mapper reads. Kept minimal on purpose: this suite asserts the pipeline
   * around the handler, not the handler's mapping, which `leagues.service`'s
   * own spec covers.
   */
  const leagueRow = {
    id: 1,
    name: "Ligue Test",
    address: null,
    regionCode: "RT",
    regionName: "Region Test",
    committees: [
      { _count: { clubs: 3 }, clubs: [{ code: "ARA0001001" }] },
      { _count: { clubs: 4 }, clubs: [{ code: "ARA0003001" }] },
    ],
  };

  const prisma = {
    client: {
      leagues: { findMany: jest.fn() },
      teams: { findUnique: jest.fn() },
      // A team's detail reads its box scores beside the team itself.
      matches: { findMany: jest.fn().mockResolvedValue([]) },
      // Terminus pings Prisma with a Mongo command first and, on the error
      // PostgreSQL gives it, falls back to `SELECT 1`.
      $runCommandRaw: jest.fn(),
      $queryRawUnsafe: jest.fn(),
    },
  };

  /** Makes the database answer Terminus's ping, or refuse it. */
  function databaseIs(state: "up" | "down") {
    prisma.client.$runCommandRaw.mockRejectedValue(
      new Error("Use the mongodb provider"),
    );
    if (state === "up") {
      prisma.client.$queryRawUnsafe.mockResolvedValue([{ "?column?": 1 }]);
    } else {
      prisma.client.$queryRawUnsafe.mockRejectedValue(
        new Error("connection refused"),
      );
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      // Silences pino-http only. `logger: false` below covers Nest's own
      // logger but not the request logger, which is middleware from
      // LoggerModule and would otherwise print a pretty-printed request and
      // response block for each of the requests this suite makes.
      .overrideProvider(PARAMS_PROVIDER_TOKEN)
      .useValue(silencedLoggerParams())
      .compile();

    app = moduleRef.createNestApplication({ logger: false });
    // The production composition, called rather than restated — see
    // common/utils/app-bootstrap.util.ts.
    configureApp(app);
    await app.init();

    server = app.getHttpServer() as Server;
    cache = app.get<Cache>(CACHE_MANAGER);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await cache.clear();
  });

  describe("global prefix", () => {
    it("serves routes under /api and nowhere else", async () => {
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);

      await request(server).get("/api/leagues").expect(200);
      await request(server).get("/leagues").expect(404);
    });

    it("excludes /metrics, and only /metrics", async () => {
      // The exclusion is one entry in `applyApiPrefix`. If it is dropped,
      // Prometheus scrapes 404 and the dashboards go flat with nothing failing
      // — so both directions are asserted, not just the reachable one.
      await request(server).get(METRICS_PATH).expect(200);
      await request(server).get(`/api${METRICS_PATH}`).expect(404);
    });

    it("does not wrap the metrics body in the envelope", async () => {
      // `TransformInterceptor` skips METRICS_PATH: a Prometheus exposition
      // body is a text format, and an envelope around it is unparseable to the
      // scraper. Asserted on the raw text: the response is `text/plain`, so
      // supertest leaves `res.body` empty and a wrapped body would still have
      // no `data` property there.
      const res = await request(server).get(METRICS_PATH).expect(200);

      expect(res.text).toMatch(/^# HELP /);
    });
  });

  describe("response envelope", () => {
    it("wraps a handler's return value under data, and sends nothing else", async () => {
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);

      const res = await request(server).get("/api/leagues").expect(200);

      expect(Object.keys(res.body)).toEqual(["data"]);
      expect(res.body.data).toEqual([
        expect.objectContaining({
          id: 1,
          name: "Ligue Test",
          clubCount: 7,
          region: { code: "RT", name: "Region Test" },
        }),
      ]);
    });
  });

  describe("route cache", () => {
    it("stores the handler's payload, not the envelope", async () => {
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);

      await request(server).get("/api/leagues").expect(200);

      // The key format is `generateCacheKey`'s, and the URL it sees already
      // carries the global prefix.
      const stored = await cache.get("/api/leagues");

      expect(Array.isArray(stored)).toBe(true);
      expect(stored).toEqual([
        expect.objectContaining({ id: 1, name: "Ligue Test" }),
      ]);
    });

    it("re-envelopes a cache hit rather than replaying a stored envelope", async () => {
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);

      const first = await request(server).get("/api/leagues").expect(200);
      const second = await request(server).get("/api/leagues").expect(200);

      // One upstream call for two requests: the second was served from cache.
      expect(prisma.client.leagues.findMany).toHaveBeenCalledTimes(1);

      // Same payload, and a full envelope both times. Were the envelope
      // cached instead of the payload, the second body would still look
      // right here — which is why the stored value is asserted directly
      // above, and why both assertions are needed to state the property.
      expect(second.body).toEqual(first.body);
      expect(Object.keys(second.body)).toEqual(["data"]);
    });
  });

  describe("undeclared query parameters", () => {
    it("rejects a parameter on a route with no query DTO, before cache and handler", async () => {
      // The cache key is the full URL, so a route that answered `?a=1` with
      // 200 would store one copy of its body per junk parameter.
      const res = await request(server).get("/api/leagues?a=1").expect(400);

      expect(res.body).toMatchObject({
        statusCode: 400,
        error: "Bad Request",
        message: ["property a should not exist"],
      });
      expect(prisma.client.leagues.findMany).not.toHaveBeenCalled();
      expect(await cache.get("/api/leagues?a=1")).toBeUndefined();
    });
  });

  describe("errors", () => {
    it("rejects a non-numeric id with 400 in the error shape", async () => {
      const res = await request(server).get("/api/teams/abc").expect(400);

      expect(res.body).toMatchObject({
        statusCode: 400,
        error: "Bad Request",
        path: "/api/teams/abc",
      });
      expect(prisma.client.teams.findUnique).not.toHaveBeenCalled();
    });

    it("rejects an id past the int4 ceiling with 400, and accepts the ceiling", async () => {
      // `ParseEntityIdPipe`'s upper bound. Without it the value reaches
      // Prisma and comes back as a 500 plus a Sentry event, from an anonymous
      // GET. The boundary value is asserted alongside it so a fencepost error
      // in the bound cannot pass.
      await request(server).get("/api/teams/2147483648").expect(400);

      prisma.client.teams.findUnique.mockResolvedValue(null);
      await request(server).get("/api/teams/2147483647").expect(404);
    });

    it("returns 404 in the error shape when the row is absent", async () => {
      prisma.client.teams.findUnique.mockResolvedValue(null);

      const res = await request(server).get("/api/teams/999999").expect(404);

      expect(res.body).toMatchObject({
        statusCode: 404,
        error: "Not Found",
        path: "/api/teams/999999",
      });
      expect(res.body).not.toHaveProperty("data");
    });

    it("rejects an undeclared query parameter with 400", async () => {
      // `forbidNonWhitelisted` on the global pipe. It holds only because the
      // pipe is global and the endpoint binds a DTO — neither half is visible
      // from a controller unit test.
      const res = await request(server).get("/api/teams?bogus=1").expect(400);

      expect(res.body.message).toEqual(
        expect.arrayContaining([expect.stringContaining("bogus")]),
      );
    });
  });

  describe("request id", () => {
    const UUID =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

    it("puts a fresh x-request-id on every response, failed ones included", async () => {
      // A caller quotes this id to find the request in Loki. A failed request
      // is the one they need it for, and an id set by an interceptor would
      // miss the exception path and requests that match no route.
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);
      prisma.client.teams.findUnique.mockResolvedValue(null);

      const responses = [
        await request(server).get("/api/leagues").expect(200),
        await request(server).get("/api/teams/abc").expect(400),
        await request(server).get("/api/teams/999999").expect(404),
        await request(server).get("/api/no-such-route").expect(404),
      ];
      const ids = responses.map((res) => res.headers["x-request-id"]);

      for (const id of ids) expect(id).toMatch(UUID);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("ignores an id the caller sends", async () => {
      // Taken as is, a caller would choose what goes into every log line of
      // its request; see mintRequestId.
      prisma.client.leagues.findMany.mockResolvedValue([leagueRow]);

      const res = await request(server)
        .get("/api/leagues")
        .set("x-request-id", "caller-chosen")
        .expect(200);

      expect(res.headers["x-request-id"]).toMatch(UUID);
    });
  });

  describe("readiness probe", () => {
    it("answers 200 while the database answers its ping", async () => {
      databaseIs("up");

      const res = await request(server).get("/api/health/ready").expect(200);

      expect(res.body).toEqual({
        data: expect.objectContaining({
          status: "ok",
          details: { database: { status: "up" } },
        }),
      });
      expect(prisma.client.$queryRawUnsafe).toHaveBeenCalledWith("SELECT 1");
      // A probe answer cached anywhere on the way would hide an outage.
      expect(res.headers["cache-control"]).toBe(
        "no-cache, no-store, must-revalidate",
      );
    });

    it("answers 503 with the health result, naming the database, once it is down", async () => {
      // Kubernetes stops routing to the pod on this status, and whoever reads
      // the body learns which indicator failed — not a generic 500 message.
      databaseIs("down");

      const res = await request(server).get("/api/health/ready").expect(503);

      expect(res.body).toEqual({
        data: expect.objectContaining({
          status: "error",
          error: { database: { status: "down" } },
          details: { database: { status: "down" } },
        }),
      });
    });
  });
});
