import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import type { INestApplication } from "@nestjs/common";
import type { NodeAdapter } from "@nestjs/platform-node";
import { type Params, PARAMS_PROVIDER_TOKEN } from "nestjs-pino";
import { type Options, pinoHttp } from "pino-http";

/** The path of a request, without the query a visitor typed. */
function pathOf(request: IncomingMessage): string {
  return (request.url ?? "").split("?", 1)[0] ?? "";
}

/**
 * One line per request: method, path, status, time and request id. What is logged is
 * listed, not what is hidden: behind the proxies a visitor's address arrives in headers,
 * and one added later must stay out.
 */
export const loggerOptions: Params = {
  // `logRequests` writes the lines: a Nest middleware misses what is refused before it.
  useExisting: true,
  pinoHttp: {
    level: "info",
    // The level by name: Loki does not read pino's numbers.
    formatters: { level: (label) => ({ level: label }) },
    serializers: {
      req: (request: { id: unknown; raw: IncomingMessage }) => ({
        id: request.id,
        method: request.raw.method,
        path: pathOf(request.raw),
      }),
      res: (response: { statusCode: number }) => ({
        status: response.statusCode,
      }),
    },
    // Never the caller's own id, which would let anyone write in the logs.
    genReqId: (_request: IncomingMessage, response: ServerResponse) => {
      const id = randomUUID();
      response.setHeader("x-request-id", id);
      return id;
    },
    // Prometheus asks every few seconds.
    autoLogging: { ignore: (request) => pathOf(request) === "/metrics" },
    customLogLevel: (_request, response, error) => {
      if (error || response.err) return "error";
      // A 5xx without an error is a failed health check: a state, not a fault.
      return response.statusCode >= 400 ? "warn" : "info";
    },
  },
};

/** Logs every request, also those Nest refuses before its middleware, such as `/%ZZ`. */
export function logRequests(app: INestApplication): void {
  const { pinoHttp: options } = app.get<Params>(PARAMS_PROVIDER_TOKEN);
  const log = Array.isArray(options)
    ? pinoHttp(options[0], options[1])
    : pinoHttp(options as Options);
  const adapter = app.getHttpAdapter() as NodeAdapter;
  adapter.setOnRequestHook((request, response, done) => {
    log(request, response);
    done();
  });
}
