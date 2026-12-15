// apps/backend/common/decorators/api-errors.decorator.ts
import { ApiErrorResponseDto } from "@common/dto";
import { applyDecorators, HttpStatus } from "@nestjs/common";
import { ApiParam, ApiResponse } from "@nestjs/swagger";

/**
 * The error responses a route documents, each with `ApiErrorResponseDto` as
 * its body, the shape `AllExceptionsFilter` sends for every error.
 *
 * Only the errors a route itself decides are documented: a 400 for a bad id or
 * query, a 404 for a missing entity. A 500 can come from any route and is left
 * out everywhere. No example bodies: the DTO's own examples describe the
 * shape, and a hand-typed message drifts from what the validators produce.
 */

/**
 * An integer id path parameter, parsed by `ParseEntityIdPipe`, and the 400 a
 * malformed one gets.
 *
 * @param name - the parameter's name in the route path, e.g. `"id"` or `"matchId"`
 * @param entity - what the id names, e.g. `"Player"`
 * @returns the combined decorators
 */
export const ApiIdParam = (name: string, entity: string) =>
  applyDecorators(
    ApiParam({ name, description: `${entity} ID`, type: Number, example: 1 }),
    ApiResponse({
      status: HttpStatus.BAD_REQUEST,
      description: "Invalid ID format",
      type: ApiErrorResponseDto,
    }),
  );

/**
 * The 404 a by-id route sends when the entity does not exist. List routes
 * return `[]` instead and never document one.
 *
 * @param entity - what was not found, e.g. `"Player"`
 * @returns the decorator
 */
export const ApiNotFound = (entity: string) =>
  ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: `${entity} not found`,
    type: ApiErrorResponseDto,
  });

/**
 * The 400 a route's validated query DTO sends for an unknown, malformed or
 * out-of-range parameter.
 *
 * @returns the decorator
 */
export const ApiBadQuery = () =>
  ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid query parameters",
    type: ApiErrorResponseDto,
  });
