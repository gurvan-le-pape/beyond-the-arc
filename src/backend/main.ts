// src/backend/main.ts
import "./instrument";

import { REQUEST_ID_HEADER } from "@common/constants";
import {
  configureApp,
  createOpenApiDocument,
  resolveCorsOrigins,
} from "@common/utils";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";

import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // Use Pino as the application logger
  app.useLogger(app.get(Logger));

  // No `credentials`: the API has no auth and sets no cookies. In production
  // the site and the API share one origin; CORS matters in dev (page on
  // :3000, API on :4000), where `exposedHeaders` lets the browser read the
  // correlation id.
  app.enableCors({
    origin: resolveCorsOrigins(),
    // The API is read-only: every route is a GET, and there is no
    // Authorization to accept. The frontend sends no Content-Type on a GET.
    methods: "GET",
    allowedHeaders: ["Content-Type"],
    exposedHeaders: [REQUEST_ID_HEADER],
  });

  // Express announces itself in `X-Powered-By` by default: a free hint about
  // the stack to anyone probing it, and no use to a client.
  app.getHttpAdapter().getInstance().disable("x-powered-by");

  // The global prefix and the ValidationPipe, shared with app.pipeline.spec.ts.
  // The OpenAPI document needs the prefix applied first.
  configureApp(app);
  const document = createOpenApiDocument(app);

  // useGlobalPrefix serves the UI at /api/docs — the only path prefix Nginx
  // proxies to the backend, so Swagger is reachable in production.
  SwaggerModule.setup("docs", app, document, { useGlobalPrefix: true });

  // Without this Nest registers no signal listeners at all, so the SIGTERM
  // every `docker compose up -d` sends kills the process outright:
  // PrismaService.onApplicationShutdown never runs and in-flight requests are cut.
  app.enableShutdownHooks();

  await app.listen(process.env.PORT || 4000);
}

bootstrap().catch((error) => {
  // The Pino logger may not be wired up yet — write straight to stderr so
  // startup failures are never silent.
  console.error("Fatal error during bootstrap:", error);
  process.exit(1);
});
