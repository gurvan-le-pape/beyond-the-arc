// apps/backend/common/interceptors/transform.interceptor.ts
import { METRICS_PATH } from "@common/constants";
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { map, Observable } from "rxjs";

/**
 * The body of every successful response: the handler's return value under
 * `data`, and nothing else.
 *
 * @see ApiEnvelope, ApiEnvelopeList, ApiEnvelopePage in `@common/decorators`,
 *   which describe this shape in the OpenAPI document
 */
export interface ApiResponse<T> {
  data: T;
}

/**
 * Wraps every successful response as `{ data }`.
 *
 * `/metrics` is the one exception: Prometheus reads a text format, and an
 * envelope around it would be unparseable. Registered globally through
 * APP_INTERCEPTOR in app.module.ts.
 */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest();
    if (request.path === METRICS_PATH) return next.handle();

    return next.handle().pipe(map((data: T) => ({ data })));
  }
}
