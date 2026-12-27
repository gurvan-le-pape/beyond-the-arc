import { type INestApplication } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";

import { logRequests } from "./common/logging";
import { ProblemFilter } from "./common/problem.filter";

/** Everything the server and the tests share. */
export function configureApp(app: INestApplication): void {
  app.useLogger(app.get(Logger));
  logRequests(app);
  app.setGlobalPrefix("api", { exclude: ["metrics"] });

  const adapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new ProblemFilter(adapterHost));

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle("Beyond The Arc").build(),
  );
  SwaggerModule.setup("docs", app, document, { useGlobalPrefix: true });
}
