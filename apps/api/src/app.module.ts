import { Module } from "@nestjs/common";
import { TerminusModule } from "@nestjs/terminus";
import { LoggerModule } from "nestjs-pino";

import { loggerOptions } from "./common/logging";
import { DatabaseHealth } from "./health/database";
import { HealthController } from "./health/health.controller";
import { MetricsController } from "./metrics.controller";

@Module({
  imports: [
    LoggerModule.forRoot(loggerOptions),
    // Its own log line would repeat the request's.
    TerminusModule.forRoot({ logger: false }),
  ],
  controllers: [HealthController, MetricsController],
  providers: [DatabaseHealth],
})
export class AppModule {}
