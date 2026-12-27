// First: Sentry only follows the modules loaded after it.
import "./instrument";

import { NestFactory } from "@nestjs/core";
import { NodeAdapter } from "@nestjs/platform-node";
import * as Sentry from "@sentry/nestjs";

import { AppModule } from "./app.module";
import { configureApp } from "./configure-app";

async function start() {
  const app = await NestFactory.create(AppModule, new NodeAdapter(), {
    bufferLogs: true,
  });
  configureApp(app);
  // Nest listens to no signal by default: a deploy would cut the requests in progress.
  app.enableShutdownHooks();
  // Longer than Traefik keeps an idle connection (90 s), or it reuses one closed here and
  // answers 502.
  app.getHttpServer().keepAliveTimeout = 95_000;
  await app.listen(process.env.PORT ?? 4000);
}

start().catch(async (error: unknown) => {
  // The logger may not exist yet.
  // eslint-disable-next-line no-console
  console.error("The API did not start:", error);
  Sentry.captureException(error);
  await Sentry.flush(2000);
  process.exit(1);
});
