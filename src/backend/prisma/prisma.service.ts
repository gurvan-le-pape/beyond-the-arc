// src/backend/prisma/prisma.service.ts
import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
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

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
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

  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
