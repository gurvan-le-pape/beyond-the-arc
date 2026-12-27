import { Controller, Get, Header, UseFilters } from "@nestjs/common";
import {
  DiskHealthIndicator,
  HealthCheck,
  HealthCheckService,
  MemoryHealthIndicator,
} from "@nestjs/terminus";

import { DatabaseHealth } from "./database";
import { HealthFilter } from "./health.filter";

@Controller("health")
@UseFilters(HealthFilter)
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealth,
    private readonly memory: MemoryHealthIndicator,
    private readonly disk: DiskHealthIndicator,
  ) {}

  /** For the alerts: the database, the memory and the disk. */
  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.database.check(),
      () => this.memory.checkHeap("memory", 300 * 1024 * 1024),
      () =>
        this.disk.checkStorage("disk", { path: "/", thresholdPercent: 0.9 }),
    ]);
  }

  /** The process answers, whatever the state of the database. Names the image's commit. */
  @Get("live")
  @Header("Cache-Control", "no-store")
  live() {
    return { status: "ok", commit: process.env.GIT_SHA ?? "dev" };
  }

  /** Visitors may be sent here: the database answers. 503 otherwise. */
  @Get("ready")
  @HealthCheck()
  ready() {
    return this.health.check([() => this.database.check()]);
  }
}
