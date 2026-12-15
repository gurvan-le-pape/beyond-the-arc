// apps/backend/common/utils/request-id.util.ts
import { randomUUID } from "node:crypto";

import { REQUEST_ID_HEADER } from "@common/constants";

interface ResponseWithHeaders {
  setHeader(name: string, value: string): unknown;
}

/**
 * Mints the correlation id for a request and puts it on the response.
 *
 * Wired into pino-http's `genReqId`, which runs once per request before
 * anything else, so every response carries the id that nestjs-pino binds to
 * the request's logger as `req.id`, and a caller can find the request in Loki
 * (`{service="backend"} | json | req_id="…"`). An interceptor would miss
 * requests that match no route and responses on the exception path.
 *
 * An inbound `x-request-id` is ignored: nothing in front of the backend sets
 * one, and reusing it would mean bounding what a caller can put in every log
 * line and response of its request.
 */
export function mintRequestId(res: ResponseWithHeaders): string {
  const id = randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}
