import { Injectable, Logger, type OnApplicationShutdown } from "@nestjs/common";
import { HealthIndicatorService } from "@nestjs/terminus";
import { Pool } from "pg";

/** Asks the database for an answer, within two seconds. */
@Injectable()
export class DatabaseHealth implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseHealth.name);
  private readonly pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
  });

  constructor(private readonly indicators: HealthIndicatorService) {
    // A pool without a listener ends the process when the database closes a connection.
    this.pool.on("error", (error) => {
      this.logger.warn(`Database connection lost: ${error.message}`);
    });
  }

  async check() {
    const indicator = this.indicators.check("database");
    try {
      await this.pool.query("SELECT 1");
      return indicator.up();
    } catch (error) {
      this.logger.warn(`Database not reached: ${String(error)}`);
      // Public: the reason, which can name the host, stays in the log.
      return indicator.down();
    }
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
