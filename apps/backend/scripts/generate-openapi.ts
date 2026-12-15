// apps/backend/scripts/generate-openapi.ts
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { applyApiPrefix, createOpenApiDocument } from "@common/utils";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "../app.module";

/**
 * Writes the OpenAPI document to docs/openapi.json at the repository root.
 * The path is fixed (derived from this file's location, no CLI input) so
 * the committed snapshot and the CI drift check always target the same file.
 *
 * Run it from the nest-CLI build so the swagger plugin metadata is
 * included — ts-node output would silently lack the inferred schemas:
 *
 *   npm run build && node dist/scripts/generate-openapi.js
 *
 * The app is created but never init'd, so no database is needed.
 */
async function generate(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false });

  // The same two calls main.ts makes, from the same module. The prefix is
  // part of the contract: without it every path lacks the `/api` the deployed
  // API serves, and the `contracts` CI job cannot notice, since both sides of
  // its diff come from this script.
  applyApiPrefix(app);
  const document = createOpenApiDocument(app);

  // Compiled location is apps/backend/dist/scripts — four levels below the
  // repository root.
  // dist/scripts/ -> apps/backend/ -> repo root.
  const outPath = resolve(__dirname, "../../../../docs/openapi.json");
  writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`OpenAPI document written to ${outPath}`);

  await app.close();
  process.exit(0);
}

generate().catch((error) => {
  console.error("Fatal error while generating the OpenAPI document:", error);
  process.exit(1);
});
