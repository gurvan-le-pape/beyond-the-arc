// src/backend/common/decorators/api-envelope.decorator.ts
import { PaginatedResponseDto } from "@common/dto";
import type { Type } from "@nestjs/common";
import { applyDecorators, HttpStatus } from "@nestjs/common";
import type { OpenAPIObject } from "@nestjs/swagger";
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiResponse,
  getSchemaPath,
} from "@nestjs/swagger";

/**
 * `SchemaObject` through a name `@nestjs/swagger` publishes. The package's
 * `exports` map hides the file that declares it, so a deep import fails
 * under `nodenext`. This resolves to `SchemaObject | ReferenceObject`, which
 * is harmless: every value built here is a schema.
 */
type SchemaObject = NonNullable<
  NonNullable<OpenAPIObject["components"]>["schemas"]
>[string];

/**
 * The three shapes `data` can take in a successful response, as decorators
 * that document the `{ data }` envelope `TransformInterceptor` sends.
 *
 * Every route under the global `/api` prefix is enveloped; `TransformInterceptor`
 * skips only `/metrics`, which is outside the prefix and serves Prometheus text
 * rather than JSON. So a 2xx on an `/api` route that is *not* declared with
 * one of these decorators is documenting a body the API does not send.
 *
 * The wrapper is written out here because a generic type parameter does not
 * survive into the OpenAPI document: one declaration of it serves every
 * endpoint, with `data` the only part that varies.
 */
const envelopeOf = (data: SchemaObject): SchemaObject => ({
  type: "object",
  properties: { data },
  required: ["data"],
});

/**
 * A single object under `data`.
 *
 * `status` exists for the one enveloped response that is not a 200: the health
 * routes' 503, which `HealthCheckExceptionFilter` wraps in the same envelope as
 * their success path. Everything else defaults to 200, which is every other
 * enveloped response in the API.
 */
export const ApiEnvelope = <TDto extends Type<unknown>>(
  dto: TDto,
  description: string,
  status: HttpStatus = HttpStatus.OK,
) =>
  applyDecorators(
    ApiExtraModels(dto),
    ApiResponse({
      status,
      description,
      schema: envelopeOf({ $ref: getSchemaPath(dto) }),
    }),
  );

/**
 * An array under `data`: the whole result set in one response.
 * `ApiEnvelopePage` is the paginated counterpart.
 */
export const ApiEnvelopeList = <TDto extends Type<unknown>>(
  dto: TDto,
  description: string,
) =>
  applyDecorators(
    ApiExtraModels(dto),
    ApiOkResponse({
      description,
      schema: envelopeOf({
        type: "array",
        items: { $ref: getSchemaPath(dto) },
      }),
    }),
  );

/**
 * A page under `data`: `PaginatedResponseDto` with typed `items`, which
 * carries `total`, `page`, `limit` and `totalPages` itself.
 */
export const ApiEnvelopePage = <TItem extends Type<unknown>>(
  itemDto: TItem,
  description: string,
) =>
  applyDecorators(
    ApiExtraModels(PaginatedResponseDto, itemDto),
    ApiOkResponse({
      description,
      schema: envelopeOf({
        allOf: [
          { $ref: getSchemaPath(PaginatedResponseDto) },
          {
            properties: {
              items: { type: "array", items: { $ref: getSchemaPath(itemDto) } },
            },
            required: ["items"],
          },
        ],
      }),
    }),
  );
