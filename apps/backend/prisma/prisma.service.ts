// apps/backend/prisma/prisma.service.ts
import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "./generated/prisma/client";

/**
 * Reads `DATABASE_URL`, and refuses to start without it. Without the check
 * the app starts and the first request fails with "Can't reach database
 * server at 127.0.0.1:5432", which never names the variable: `PrismaPg`
 * falls back to libpq's defaults.
 *
 * It runs in `onModuleInit`, not in the constructor or `prisma.config.ts`:
 * `prisma generate` and the specs that compile the app to read its routes
 * run with the variable unset.
 */
function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. The backend cannot start without a database " +
        "connection string; set it in the environment (compose passes it from " +
        "the repository-root .env). Refusing to fall back to libpq defaults, " +
        "which would silently target 127.0.0.1:5432.",
    );
  }
  return url;
}

/**
 * Owns the one PrismaClient and its `pg` pool: connects at startup, and ends
 * the pool on shutdown once no request can use it any more.
 *
 * It holds the client in `client` rather than extending PrismaClient: a field
 * can take the new object `$extends` returns, which a subclass cannot become,
 * and specs replace the whole client with one plain mock.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnApplicationShutdown {
  readonly client: PrismaClient;

  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
    });
    this.client = new PrismaClient({ adapter });
  }

  async onModuleInit() {
    requireDatabaseUrl();
    await this.client.$connect();
  }

  /**
   * Closes the database connection in `onApplicationShutdown` because, on
   * SIGTERM, Nest runs every `onModuleDestroy` before it closes the HTTP server
   * and only this hook after: closed any earlier, requests still in flight fail
   * with a 500, on every rolling update.
   */
  async onApplicationShutdown() {
    await this.client.$disconnect();
  }
}
