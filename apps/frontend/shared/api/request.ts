// apps/frontend/shared/api/request.ts
import { ApiError } from "@/shared/types/Api";
import { toApiError } from "@/shared/utils/toApiError";

const isServer = typeof window === "undefined";

/**
 * Where the backend is, from wherever this runs. A server render reaches it
 * over the internal network; the browser goes through its public URL.
 * `INTERNAL_API_URL` is not `NEXT_PUBLIC_`, so the browser bundle never sees it.
 *
 * Neither has a default: the deployment sets `INTERNAL_API_URL` (the cluster's
 * frontend manifest, or Compose from `.env`), and a hard-coded URL here would
 * only hide one that forgot to.
 * `NEXT_PUBLIC_API_URL` is inlined into the browser bundle at build time.
 */
const BASE_URL = isServer
  ? process.env.INTERNAL_API_URL
  : process.env.NEXT_PUBLIC_API_URL;
const BASE_URL_NAME = isServer ? "INTERNAL_API_URL" : "NEXT_PUBLIC_API_URL";

/**
 * Native fetch has no default timeout, so without this a hung backend would
 * block a server render, or leave a query pending, indefinitely.
 */
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * The socket errors of a connection that closed under a request before any
 * response came back: a kept-alive connection to a backend pod as it shuts
 * down in a rolling update, closed just as the request went out on it. Node's
 * fetch reports it as `ECONNRESET` or `UND_ERR_SOCKET` ("other side closed"),
 * and `ECONNREFUSED` when the pod has already stopped listening.
 */
const DROPPED_CONNECTION_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "UND_ERR_SOCKET",
]);

/**
 * How long a server-side response stays in Next's Data Cache, in seconds.
 *
 * The route decides when a page renders; this decides how long its data lives.
 * A `revalidate` on the page is a different, weaker thing: it caches rendered
 * HTML, it cannot apply to a `force-dynamic` route, and it does nothing at all
 * unless the fetch underneath is itself cacheable. A fetch that passes neither
 * `cache` nor `next.revalidate` is `no-store` in Next 15, which means one
 * backend round trip per request per page.
 *
 * In the browser the option is ignored; there, freshness is the query's
 * `staleTime`. Both answer the same question — how often does this actually
 * change? — so an endpoint's tier and its query's `staleTime` should agree.
 */
export const ServerRevalidate = {
  /**
   * Competition structure and geography. Only changes when the static-data
   * migration is refreshed, which is a manual, occasional job.
   */
  REFERENCE: 86_400,
  /**
   * Entities that move with a data refresh rather than with play: players,
   * teams, championships, pools.
   */
  DEFAULT: 3_600,
  /** Anything the match scheduler writes: results, stats, standings. */
  LIVE: 60,
  /**
   * Lists of matches, which carry a live match's score so far: the engine
   * moves it every 5 s, and the API keeps such a list for the same 5 s.
   */
  SCORES: 5,
} as const;

interface RequestOptions {
  /** Query-string parameters; `undefined` and `null` values are left out. */
  readonly params?: object;
  /**
   * Seconds to keep the response in the Data Cache on the server. Defaults to
   * `ServerRevalidate.DEFAULT` — caching is opt-out rather than opt-in so a
   * new endpoint cannot silently reintroduce a per-request query.
   */
  readonly revalidate?: number;
  /**
   * TanStack Query's `queryFn` signal. Passing it is what lets query-core
   * abort a superseded request: it only cancels when the signal was read.
   */
  readonly signal?: AbortSignal;
}

/**
 * GETs one backend endpoint and returns its `data`, from a server component
 * or from the browser alike — the same call either way, so a feature writes
 * each endpoint once.
 *
 * A non-2xx response throws an `ApiError` carrying the HTTP status and the
 * `x-request-id`, which `handleServerError` and the query retry policy read.
 * In the browser, a request that got no response at all (offline, refused,
 * aborted, timed out) throws an `ApiError` with `statusCode: 0`. On the server
 * a dropped connection is retried once (`fetchRetryingDroppedConnection`), and
 * any other failure is rethrown untouched, because Next signals its own render
 * control flow by throwing out of `fetch` and that must not be repackaged.
 *
 * @param path - the endpoint, from the API root, e.g. `/matches/12`
 * @param options - query parameters, server cache window, abort signal
 * @returns the response's `data` field
 */
export async function request<T>(
  path: string,
  {
    params,
    revalidate = ServerRevalidate.DEFAULT,
    signal,
  }: RequestOptions = {},
): Promise<T> {
  if (!BASE_URL) throw new Error(`${BASE_URL_NAME} is not set`);

  const { signal: combined, release } = withTimeout(signal);
  try {
    let response: Response;
    try {
      // No Content-Type: a GET carries no body, and in the browser the header
      // would turn every request into a CORS preflight plus the request.
      response = await fetchRetryingDroppedConnection(
        `${BASE_URL}${path}${toQueryString(params)}`,
        { next: { revalidate }, signal: combined },
      );
    } catch (error) {
      if (isServer) throw error;
      throw new ApiError({
        statusCode: 0,
        message: error instanceof Error ? error.message : String(error),
        error: error instanceof Error ? error.name : "NetworkError",
      });
    }

    if (!response.ok) throw await toApiError(response);

    const body: unknown = await response.json();
    return (
      body !== null && typeof body === "object" && "data" in body
        ? body.data
        : body
    ) as T;
  } finally {
    release();
  }
}

/**
 * `fetch`, sent a second time on the server when the first attempt's
 * connection dropped before a response. The second attempt opens a new
 * connection, which the Service routes to a pod that is still serving. Every
 * endpoint is a read-only GET, so sending one twice changes nothing.
 *
 * Server only: in the browser a failed request becomes an `ApiError` 0, which
 * the query retry policy already retries.
 *
 * @param url - the full request URL
 * @param init - the request options, signal included
 * @returns the response of the first attempt, or of the second
 */
async function fetchRetryingDroppedConnection(
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (!isServer || !isDroppedConnection(error) || init.signal?.aborted)
      throw error;
    return fetch(url, init);
  }
}

/**
 * Whether a fetch rejection is a dropped connection: Node's fetch throws a
 * `TypeError` whose `cause` carries the socket error's code.
 *
 * @param error - what fetch rejected with
 * @returns true for the codes in `DROPPED_CONNECTION_CODES`
 */
function isDroppedConnection(error: unknown): boolean {
  if (!(error instanceof TypeError)) return false;
  // `Error.cause` is ES2022; this project's lib is ES2021.
  const cause: unknown = Reflect.get(error, "cause");
  return (
    cause !== null &&
    typeof cause === "object" &&
    "code" in cause &&
    typeof cause.code === "string" &&
    DROPPED_CONNECTION_CODES.has(cause.code)
  );
}

/**
 * One signal that aborts when the caller's does or when the timeout elapses,
 * whichever comes first; the timeout covers reading the body too.
 *
 * Built on `AbortController` and `setTimeout` rather than `AbortSignal.any`:
 * this runs in the browser, and `any` needs Safari 17.4, above the support
 * floor. Where it is missing it throws before the request is sent, so every
 * query fails on an older iPhone. The `dom` lib types it regardless of the
 * ES2021 target, so the compiler does not catch it.
 *
 * @param signal - the caller's signal, if any
 * @returns the signal to fetch with, and `release` to clear the timer and
 * listener once the request is done
 */
function withTimeout(signal?: AbortSignal): {
  signal: AbortSignal;
  release: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException("The request timed out.", "TimeoutError"),
      ),
    REQUEST_TIMEOUT_MS,
  );
  const forward = () => controller.abort(signal?.reason);
  if (signal?.aborted) forward();
  else signal?.addEventListener("abort", forward, { once: true });

  return {
    signal: controller.signal,
    release: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forward);
    },
  };
}

function toQueryString(params?: object): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null)
      search.append(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
