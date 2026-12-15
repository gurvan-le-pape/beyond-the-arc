// apps/backend/test/silenced-logger-params.ts
import type { DynamicModule, ValueProvider } from "@nestjs/common";
import { LoggerModule, type Params, PARAMS_PROVIDER_TOKEN } from "nestjs-pino";

import { AppModule } from "../app.module";

/**
 * The logger options AppModule registers, with the request logger silenced.
 *
 * For the specs that compose the whole app. Replacing the options outright
 * would also drop what they wire into every request — the response's
 * `x-request-id`, the logged-header allowlist, the per-status log level — so
 * the app under test would no longer be the one production runs.
 *
 * @returns AppModule's own `LoggerModule.forRoot` options, at level silent
 */
export function silencedLoggerParams(): Params {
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
