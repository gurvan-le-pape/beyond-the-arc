import { STATUS_CODES } from "node:http";

import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
} from "@nestjs/common";
import type { HttpAdapterHost } from "@nestjs/core";
import * as Sentry from "@sentry/nestjs";

/** An error as RFC 9457 describes it. `about:blank` means the status says it all. */
interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
}

/** Answers every error as `application/problem+json`, and reports the server's own. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const problem: Problem = {
      type: "about:blank",
      title: STATUS_CODES[status] ?? "Unknown Error",
      status,
    };
    const response = host
      .switchToHttp()
      .getResponse<{ err?: unknown; headersSent: boolean }>();

    if (status >= 500) {
      Sentry.captureException(exception);
      // The request's log line carries this error. The visitor never sees its message,
      // which can hold a piece of a query.
      response.err = exception;
    } else if (exception instanceof HttpException) {
      problem.detail = exception.message;
    }

    const { httpAdapter } = this.adapterHost;
    httpAdapter.setHeader(response, "Content-Type", "application/problem+json");
    httpAdapter.setHeader(response, "Cache-Control", "no-store");
    httpAdapter.reply(response, JSON.stringify(problem), status);
  }
}
