// src/backend/app.module.ts
import { CommonModule } from "@common/common.module";
import { CACHE_MAX_ENTRIES, CACHE_TTL, METRICS_PATH } from "@common/constants";
import { MetricsController } from "@common/controllers/metrics.controller";
import { AllExceptionsFilter } from "@common/filters";
import {
  HttpMetricsInterceptor,
  TransformInterceptor,
} from "@common/interceptors";
import {
  BoundedMemoryStore,
  failureLogProps,
  requestLogLevel,
  resolveRequestId,
  serializeRequestLog,
  serializeResponseLog,
} from "@common/utils";
import { ChampionshipsModule } from "@modules/competitions/championships/championships.module";
import { LeaderboardsModule } from "@modules/competitions/leaderboards/leaderboards.module";
import { PoolsModule } from "@modules/competitions/pools/pools.module";
import { HealthModule } from "@modules/health/health.module";
import { MatchesModule } from "@modules/matches/matches.module";
import { ClubsModule } from "@modules/organizations/clubs/clubs.module";
import { CommitteesModule } from "@modules/organizations/committees/committees.module";
import { LeaguesModule } from "@modules/organizations/leagues/leagues.module";
import { PlayersModule } from "@modules/players/players.module";
import { StatsModule } from "@modules/stats/stats.module";
import { TeamsModule } from "@modules/teams/teams.module";
import { CacheModule } from "@nestjs/cache-manager";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { SentryModule } from "@sentry/nestjs/setup";
import {
  makeCounterProvider,
  makeHistogramProvider,
  PrometheusModule,
} from "@willsoto/nestjs-prometheus";
import { Keyv } from "keyv";
import { LoggerModule } from "nestjs-pino";
import { PrismaModule } from "prisma/prisma.module";

@Module({
  imports: [
    SentryModule.forRoot(),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === "production" ? "info" : "debug",
        transport:
          process.env.NODE_ENV === "production"
            ? undefined
            : { target: "pino-pretty", options: { colorize: true } },
        // A header allowlist, not a redact list, so no visitor IP reaches the
        // logs; see request-log.util.ts. `res` keeps the status only.
        serializers: { req: serializeRequestLog, res: serializeResponseLog },
        // The level as its label ("warn"), not pino's number (40): Loki only
        // detects a level string, so `| json | level="error"` needs it.
        formatters: { level: (label) => ({ level: label }) },
        // Every request except Prometheus scraping /metrics every 15 s.
        autoLogging: {
          ignore: (req) => req.url?.split("?")[0] === METRICS_PATH,
        },
        // Also writes the id back to the caller; see resolveRequestId.
        genReqId: (req, res) => resolveRequestId(req, res),
        // One line per request, failed or not: the exception filters attach
        // their fields to the response and these log them at the right level.
        customLogLevel: requestLogLevel,
        customProps: failureLogProps,
      },
    }),
    PrometheusModule.register({
      defaultMetrics: { enabled: true },
      path: METRICS_PATH,
      controller: MetricsController,
    }),
    CacheModule.register({
      isGlobal: true,
      ttl: CACHE_TTL.MODERATE_DATA,
      // The ceiling has to be expressed as a store. `max` on this object is
      // silently discarded: with no `stores` supplied, @nestjs/cache-manager@3
      // forwards only ttl/refreshThreshold/nonBlocking to createCache(), which
      // then builds a `new Keyv()` over an unbounded Map. Since the cache is
      // keyed by request URL on a public unauthenticated API, that is an
      // open-ended heap. Keyv still owns TTL and expiry; the store only bounds
      // how many entries may exist at once.
      stores: [
        new Keyv({
          store: new BoundedMemoryStore(CACHE_MAX_ENTRIES),
          ttl: CACHE_TTL.MODERATE_DATA,
        }),
      ],
    }),
    ClubsModule,
    CommonModule,
    CommitteesModule,
    LeaguesModule,
    ChampionshipsModule,
    LeaderboardsModule,
    PoolsModule,
    MatchesModule,
    PlayersModule,
    TeamsModule,
    StatsModule,
    PrismaModule,
    HealthModule,
  ],
  controllers: [],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
    { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
    makeCounterProvider({
      name: "http_requests_total",
      help: "Total HTTP requests",
      labelNames: ["method", "route", "status_code"],
    }),
    makeHistogramProvider({
      name: "http_request_duration_seconds",
      help: "HTTP request duration in seconds",
      labelNames: ["method", "route", "status_code"],
      buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
    }),
  ],
})
export class AppModule {}
