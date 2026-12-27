import { Controller, Get, type INestApplication, Post } from "@nestjs/common";
import { NodeAdapter } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";
import * as Sentry from "@sentry/nestjs";
import { type Params, PARAMS_PROVIDER_TOKEN } from "nestjs-pino";
import { Writable } from "node:stream";

import { AppModule } from "../src/app.module";
import { loggerOptions } from "../src/common/logging";
import { configureApp } from "../src/configure-app";
import { sentryOptions } from "../src/sentry.options";

@Controller("broken")
class BrokenController {
  @Get()
  read() {
    throw new Error("password in a query");
  }

  @Post()
  write() {
    throw new Error("password in a query");
  }
}

interface Line {
  level: string;
  req: { id: string; method: string; path: string };
  res: { status: number };
  responseTime: number;
}

// The lines of code around a fault are this file's, which holds the planted words.
const withoutSourceLines = (key: string, value: unknown) =>
  ["pre_context", "context_line", "post_context"].includes(key)
    ? undefined
    : value;

const logs: string[] = [];
const reports: Sentry.Event[] = [];
/** Everything sent to Sentry, the envelopes' own headers included. */
const sent: string[] = [];
let app: INestApplication;
let url: string;

beforeAll(async () => {
  // A port nothing listens on: the database is down for the whole file.
  process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
  Sentry.init({
    ...sentryOptions,
    // The organisation comes from the address, as with the real one.
    dsn: "https://key@o1.ingest.sentry.test/1",
    // What leaves for Sentry, after its own last clean-up.
    transport: () => ({
      send: (envelope) => {
        for (const [header, payload] of envelope[1]) {
          if (header.type === "event") reports.push(payload as Sentry.Event);
        }
        sent.push(JSON.stringify(envelope, withoutSourceLines));
        return Promise.resolve({});
      },
      flush: () => Promise.resolve(true),
    }),
  });
  const stream = new Writable({
    write: (line: Buffer, _encoding, done) => {
      logs.push(line.toString());
      done();
    },
  });
  const params: Params = {
    ...loggerOptions,
    pinoHttp: [loggerOptions.pinoHttp as object, stream],
  };
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [BrokenController],
  })
    .overrideProvider(PARAMS_PROVIDER_TOKEN)
    .useValue(params)
    .compile();
  app = module.createNestApplication(new NodeAdapter());
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  // By name: `127.0.0.1` is then only the caller's address.
  url = (await app.getUrl()).replace("127.0.0.1", "localhost");
});

afterAll(async () => {
  await app.close();
  await Sentry.close();
});

beforeEach(() => {
  logs.length = 0;
  reports.length = 0;
  sent.length = 0;
});

describe("health", () => {
  it("stays alive without the database, but not ready, and reports no fault", async () => {
    const live = await fetch(`${url}/api/health/live`);
    const ready = await fetch(`${url}/api/health/ready`);

    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: "ok", commit: "dev" });
    expect(ready.status).toBe(503);
    expect(await ready.json()).toMatchObject({
      details: { database: { status: "down" } },
    });
    await Sentry.flush();
    expect(reports).toHaveLength(0);
  });
});

describe("errors", () => {
  it("answers an unknown address as a problem", async () => {
    const response = await fetch(`${url}/api/nothing`);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe(
      "application/problem+json",
    );
    expect(await response.json()).toMatchObject({
      type: "about:blank",
      title: "Not Found",
      status: 404,
    });
    await Sentry.flush();
    expect(reports).toHaveLength(0);
  });

  it("reports a fault without telling the visitor what it was", async () => {
    const response = await fetch(`${url}/api/broken`);

    expect(await response.json()).toEqual({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
    });
    await Sentry.flush();
    expect(reports).toHaveLength(1);
    expect(logs.join("")).toContain("password in a query");
  });
});

describe("logs", () => {
  it("has a line for a request refused before it reaches a route", async () => {
    const badAddress = await fetch(`${url}/api/%ZZ`);
    const badBody = await fetch(`${url}/api/broken`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });

    expect([badAddress.status, badBody.status]).toEqual([400, 400]);
    const ids = logs.map((line) => (JSON.parse(line) as Line).req.id);
    expect(ids).toEqual([
      badAddress.headers.get("x-request-id"),
      badBody.headers.get("x-request-id"),
    ]);
  });
});

describe("personal data", () => {
  it("reaches neither the logs nor Sentry", async () => {
    const response = await fetch(`${url}/api/broken?q=secret-query`, {
      method: "POST",
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        "x-forwarded-for": "203.0.113.7",
        "x-request-id": "secret-id",
        cookie: "theme=secret-cookie",
        "user-agent": "secret-agent",
        "content-type": "application/json",
        "sentry-trace": "0123456789abcdef0123456789abcdef-0123456789abcdef-1",
        baggage: "sentry-release=secret-baggage",
      },
      body: JSON.stringify({ name: "secret-body" }),
    });

    await Sentry.flush();

    expect(logs).toHaveLength(1);
    const line = JSON.parse(logs[0] ?? "") as Line;
    expect(line.level).toBe("error");
    expect(line.req).toEqual({
      id: response.headers.get("x-request-id"),
      method: "POST",
      path: "/api/broken",
    });
    expect(line.res).toEqual({ status: 500 });
    expect(typeof line.responseTime).toBe("number");
    expect(reports).toHaveLength(1);
    for (const text of [...logs, ...sent]) {
      expect(text).not.toMatch(
        /secret-|203\.0\.113\.7|127\.0\.0\.1|0123456789abcdef/,
      );
    }
  });
});
