import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Empty for the commands that reach no database, such as `prisma generate`.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
