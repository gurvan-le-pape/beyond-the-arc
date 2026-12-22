// apps/frontend/shared/utils/handleServerError.ts
import { notFound, unstable_rethrow } from "next/navigation";

import { ApiError } from "@/shared/types/Api";

import { logger } from "./logger";

/**
 * Handles, and logs, the failure of a server-side fetch the page cannot do
 * without. `handleOptionalServerError` is for one it can.
 *
 * A 404 is an expected outcome on a detail route — it is handled by rendering
 * the not-found boundary, so it is not an error-level event. Anything else
 * propagates, to `withServerErrorState` on a dynamic page and to Next on an ISR
 * one, and is logged here once on the way past rather than at every layer it
 * crosses.
 *
 * @param error - whatever the server-side fetch rejected with
 * @returns never — a 404 throws into the not-found boundary, anything else rethrows
 */
export function handleServerError(error: unknown): never {
  if (error instanceof ApiError && error.statusCode === 404) notFound();

  logger.error(error, buildContext(error));
  throw error;
}

/**
 * For a fetch the page can do without: logged like any other failure, then
 * answered with `null`, which the page shows as information it could not get.
 * A 404 is logged too: a page asks only for what its own data points to.
 * What Next itself throws out of `fetch` to steer the render is not a failure,
 * and goes on.
 *
 * @param error - whatever the server-side fetch rejected with
 * @returns null, in place of the data
 */
export function handleOptionalServerError(error: unknown): null {
  unstable_rethrow(error);
  logger.error(error, buildContext(error));
  return null;
}

/**
 * The id goes in the *message*, not just on the error object.
 *
 * `logger.error` writes the console line with `console.error`, so an own property of the error
 * would only appear in the trailing block `util.inspect` prints after the
 * stack — and the log shipper sends each of those as its own line, unattached to
 * anything searchable. Putting it in the first line is what makes
 * `{service="frontend"} |= "<id>"` and `{service="backend"} | json | req_id="<id>"`
 * name the same request.
 *
 * @param error - the failure being logged; an `ApiError` contributes its request id
 * @returns the log message's first line, with the id inline where there is one
 */
function buildContext(error: unknown): string {
  const requestId = error instanceof ApiError ? error.requestId : undefined;

  return requestId
    ? `Server fetch failed x-request-id=${requestId}`
    : "Server fetch failed";
}
