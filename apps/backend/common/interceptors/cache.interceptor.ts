// apps/backend/common/interceptors/cache.interceptor.ts
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  mixin,
  NestInterceptor,
  Type,
} from "@nestjs/common";
import { Cache } from "cache-manager";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { from, lastValueFrom, Observable, of } from "rxjs";
import { finalize, mergeMap, shareReplay } from "rxjs/operators";

/**
 * Upstream calls in flight, by cache key. Module scope, so every class
 * `CacheInterceptor()` mints shares it: a request deduplicates against one
 * reaching another route's interceptor instance. A key is present only while
 * its call is in flight; `finalize` deletes it on completion, error and
 * cancellation.
 */
const inFlightByKey = new Map<string, Promise<unknown>>();

/**
 * A route's response cache, keyed by its URL.
 *
 * @param ttlMs - how long an entry lives, in **milliseconds**: cache-manager 7
 *   sits on Keyv, whose `ttl` is milliseconds. A seconds value does not fail;
 *   it expires the entry 1000x early and looks like a cache that never hits.
 *   Pass a `CACHE_TTL` constant, or a function of the response returning one,
 *   for a route whose responses go stale at different speeds.
 * @returns the interceptor class for `@UseInterceptors`
 */
export function CacheInterceptor(
  ttlMs: number | ((response: unknown) => number),
): Type<NestInterceptor> {
  const ttlFor = typeof ttlMs === "number" ? () => ttlMs : ttlMs;
  @Injectable()
  class MixinCacheInterceptor implements NestInterceptor {
    constructor(
      @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
      @InjectPinoLogger(MixinCacheInterceptor.name)
      private readonly logger: PinoLogger,
    ) {}

    async intercept(
      context: ExecutionContext,
      next: CallHandler,
    ): Promise<Observable<unknown>> {
      const request = context.switchToHttp().getRequest();
      const { method, url } = request;

      // Every route is a GET, but Express answers HEAD from the GET handler:
      // a HEAD response has no body to cache.
      if (method !== "GET") {
        return next.handle();
      }

      const cacheKey = this.generateCacheKey(url);
      const cachedResponse = await this.cacheManager.get(cacheKey);

      // Use !== undefined so falsy values (false, 0, "") are still served
      // from cache rather than being treated as a miss.
      if (cachedResponse !== undefined) {
        this.logger.debug({ cacheKey, url, action: "cache.hit" }, "Cache hit");
        return of(cachedResponse);
      }

      // If another request is already fetching this resource, reuse its
      // Promise rather than firing a duplicate upstream call.
      //
      // We return a *fresh* Observable wrapping the shared Promise, not the
      // original observable stream. This keeps concerns separate:
      //   - `inFlightByKey` owns the upstream call (deduplicated data fetch)
      //   - each caller gets its own Observable (independent stream lifecycle)
      //
      // Concretely: `from(promise)` emits the resolved value once and
      // completes, which is identical behaviour to what the primary caller's
      // `upstream$` produces for this JSON API use-case.
      const existing = inFlightByKey.get(cacheKey);
      if (existing) {
        this.logger.debug(
          { cacheKey, url, action: "cache.inflight" },
          "Joining in-flight request",
        );
        return from(existing);
      }

      this.logger.debug({ cacheKey, url, action: "cache.miss" }, "Cache miss");

      // Build the upstream observable. shareReplay(1) multicasts the single
      // upstream execution to both the returned observable (consumed by NestJS)
      // and lastValueFrom below (used to register the dedup promise) — ensuring
      // next.handle() is only subscribed to once regardless of how many
      // consumers reference upstream$.
      const upstream$ = next.handle().pipe(
        mergeMap(async (response) => {
          const ttl = ttlFor(response);
          await this.cacheManager.set(cacheKey, response, ttl);
          this.logger.debug(
            { cacheKey, url, ttl, action: "cache.set" },
            "Response cached",
          );
          return response;
        }),
        // Guaranteed cleanup on completion, error, *and* cancellation.
        // Keeping the delete here (rather than in mergeMap) means a thrown
        // error can never leave a stale rejected Promise poisoning the map.
        finalize(() => {
          inFlightByKey.delete(cacheKey);
        }),
        shareReplay(1),
      );

      // Store the data Promise for dedup *before* returning the observable.
      // `lastValueFrom` resolves with the final emitted value, which for this
      // single-emission stream equals the full response — exactly what late
      // joiners need from `from(existing)` above.
      const inFlight = lastValueFrom(upstream$);
      // If the upstream errors and no late joiner ever consumed this promise,
      // its rejection would be unhandled — and an unhandled rejection
      // terminates the Node process, so any error on a cached endpoint would
      // crash the whole API. The no-op handler defuses that; late joiners
      // still receive the real rejection through their own `from(inFlight)`
      // subscription.
      inFlight.catch(() => {});
      inFlightByKey.set(cacheKey, inFlight);

      return upstream$;
    }

    /**
     * Produces a stable cache key from a URL.
     *
     * Query parameters are sorted so `/items?b=2&a=1` and `/items?a=1&b=2`
     * resolve to the same entry. The key holds nothing but the URL: the API is
     * public and has no user, so no response varies by caller.
     *
     * The normalized URL is used verbatim. It must NOT be run through a
     * character replacement: `URLSearchParams.toString()` has already
     * percent-encoded the query, so any lossy replace maps distinct queries
     * onto one key and serves one caller's response to another. `?search=A.S`
     * and `?search=A_S` are 15 clubs and 637 clubs; collapsing `.` to `_` would
     * serve whichever arrives second the first one's body.
     *
     * The store is an in-memory Map, so the key needs no escaping — it is
     * never rendered and never reaches a query language. Should a Keyv/Redis
     * store ever be added, HASH the key (it has no length bound and Redis caps
     * keys at 512 MB); do not reintroduce a replace.
     */
    private generateCacheKey(url: string): string {
      // `split` always returns at least one element: the path.
      const [path, query] = url.split("?") as [string, string?];

      const normalizedQuery = query
        ? new URLSearchParams(
            [...new URLSearchParams(query).entries()].sort(([a], [b]) =>
              a.localeCompare(b),
            ),
          ).toString()
        : "";

      return normalizedQuery ? `${path}?${normalizedQuery}` : path;
    }
  }

  return mixin(MixinCacheInterceptor);
}
