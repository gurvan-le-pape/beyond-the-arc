// src/backend/common/interceptors/transform.interceptor.ts
import { ApiEnvelopeDto, ApiListMetaDto, ApiPageMetaDto } from "@common/dto";
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { map, Observable } from "rxjs";

import { SKIP_TRANSFORM_KEY } from "./skip-transform.interceptor";

/**
 * What `generateMeta` can produce: always a `count`, plus the three pagination
 * numbers when the payload is a page.
 *
 * `Partial<ApiPageMetaDto>` rather than a union with `ApiPageMetaDto` because
 * the paginated branch reads `page` and `limit` off an untyped payload and
 * computes `totalPages` only when `limit` is set — so at the type level any of
 * the three may be missing, even though every paginated endpoint in the API
 * supplies all three today (`resolvePagination` always defaults them).
 */
type EnvelopeMeta = ApiListMetaDto & Partial<ApiPageMetaDto>;

/**
 * The envelope this interceptor emits, defined in terms of the DTOs that
 * publish it rather than restating their fields.
 *
 * Extending `ApiEnvelopeDto` and building `meta` out of `ApiListMetaDto` /
 * `ApiPageMetaDto` means a field renamed on either side stops compiling here.
 *
 * @see ApiEnvelopeDto — the published counterpart
 * @see ApiEnvelope, ApiEnvelopeList, ApiEnvelopePage in `@common/decorators`
 */
export interface ApiResponse<T> extends ApiEnvelopeDto {
  /** The handler's return value — what the document describes per endpoint. */
  data: T;

  /** Absent entirely on single-object responses; see `generateMeta`. */
  meta?: EnvelopeMeta;
}

/**
 * Wraps every successful response in the envelope
 * `{ data, timestamp, path, statusCode }`. An array response also gets
 * `meta: { count }`, and a paginated one `meta: { count, page, limit,
 * totalPages }`; a single object gets no `meta`.
 *
 * Registered globally through APP_INTERCEPTOR in app.module.ts, not with
 * `useGlobalInterceptors(new TransformInterceptor())`: the constructor takes a
 * Reflector, which only injection supplies.
 */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_TRANSFORM_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skip) return next.handle();

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((data) => ({
        data,
        meta: this.generateMeta(data),
        timestamp: new Date().toISOString(),
        path: request.url,
        statusCode: response.statusCode,
      })),
    );
  }

  private generateMeta(data: T): ApiResponse<T>["meta"] {
    // If data is an array, include count
    if (Array.isArray(data)) {
      return { count: data.length };
    }

    // For paginated responses (if data has pagination info)
    if (
      data &&
      typeof data === "object" &&
      "items" in data &&
      "total" in data
    ) {
      const paginatedData = data as {
        items: unknown[];
        total: number;
        page?: number;
        limit?: number;
      };

      return {
        count: paginatedData.items.length,
        page: paginatedData.page,
        limit: paginatedData.limit,
        totalPages: paginatedData.limit
          ? Math.ceil(paginatedData.total / paginatedData.limit)
          : undefined,
      };
    }

    return undefined;
  }
}
