// src/backend/common/utils/request-id.util.ts
import { randomUUID } from "node:crypto";

import { REQUEST_ID_HEADER } from "@common/constants";

/**
 * What a caller-supplied request id has to look like to be reused: word
 * characters, dots and dashes, 1 to 128 of them. That admits a UUID, Nginx's
 * `$request_id` and Cloudflare's `cf-ray`. Without a bound, whatever a caller
 * sends lands in every log line of that request and is echoed back in a
 * response header; an empty value would correlate to nothing.
 */
const SAFE_REQUEST_ID = /^[\w.-]{1,128}$/;

interface RequestWithHeaders {
  headers?: Record<string, unknown>;
}

interface ResponseWithHeaders {
  setHeader(name: string, value: string): unknown;
}

/**
 * Resolves the correlation id for a request and puts it on the response.
 *
 * Wired into pino-http's `genReqId`, which runs once per request before
 * anything else, so every response carries the id that nestjs-pino binds to
 * the request's logger as `req.id`, and a caller can find the request in Loki
 * (`{service="backend"} | json | req_id="…"`). An interceptor would miss
 * requests that match no route and responses on the exception path.
 *
 * A valid inbound id is reused; anything else is replaced, not rejected.
 */
export function resolveRequestId(
  req: RequestWithHeaders,
  res: ResponseWithHeaders,
): string {
  const inbound = req.headers?.[REQUEST_ID_HEADER];
  const id =
    typeof inbound === "string" && SAFE_REQUEST_ID.test(inbound)
      ? inbound
      : randomUUID();

  res.setHeader(REQUEST_ID_HEADER, id);

  return id;
}
