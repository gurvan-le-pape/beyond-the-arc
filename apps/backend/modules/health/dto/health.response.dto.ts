// apps/backend/modules/health/dto/health.response.dto.ts
import { ApiProperty } from "@nestjs/swagger";

/**
 * One indicator's verdict inside a Terminus health result.
 *
 * Terminus keys these by indicator name (`database`, `memory_heap`,
 * `storage`), so the containing maps are documented as
 * `additionalProperties` rather than as fixed fields — adding an indicator to
 * `health.controller.ts` must not require editing a DTO.
 */
export class HealthIndicatorDto {
  @ApiProperty({
    description: 'Indicator verdict — "up" or "down"',
    example: "up",
    type: String,
  })
  status!: string;
}

/**
 * The Terminus health result, as it appears **inside the envelope's `data`**.
 *
 * `@HealthCheck()` from `@nestjs/terminus` documents this object as the whole
 * response body. It is not: `TransformInterceptor` wraps the success path and
 * `HealthCheckExceptionFilter` wraps the 503, so both statuses ship it under
 * `data` alongside `timestamp`, `path` and `statusCode`. Measured on the wire
 * — `/api/health` 200 returns
 * `{ data: { status, info, error, details }, timestamp, path, statusCode }`.
 *
 * Declaring it as a DTO is what lets the envelope decorators describe these
 * three routes the same way as every other route, instead of leaving Terminus's
 * unwrapped schema to contradict them.
 */
export class HealthCheckResultDto {
  @ApiProperty({
    description: 'Overall result — "ok" when every indicator is up',
    example: "ok",
    type: String,
  })
  status!: string;

  @ApiProperty({
    description: "Indicators that are up, keyed by indicator name",
    example: { database: { status: "up" } },
    additionalProperties: { $ref: "#/components/schemas/HealthIndicatorDto" },
    nullable: true,
  })
  info?: Record<string, HealthIndicatorDto>;

  @ApiProperty({
    description: "Indicators that are down, keyed by indicator name",
    example: {},
    additionalProperties: { $ref: "#/components/schemas/HealthIndicatorDto" },
    nullable: true,
  })
  error?: Record<string, HealthIndicatorDto>;

  @ApiProperty({
    description: "Every indicator's verdict, up or down, keyed by name",
    example: {
      database: { status: "up" },
      memory_heap: { status: "up" },
      storage: { status: "up" },
    },
    additionalProperties: { $ref: "#/components/schemas/HealthIndicatorDto" },
  })
  details!: Record<string, HealthIndicatorDto>;
}

/**
 * The liveness probe's payload — it does not run Terminus indicators, it just
 * answers that the process is up. It is a DTO so the route documents a body:
 * it has no `@HealthCheck()` to supply one.
 */
export class LivenessResponseDto {
  @ApiProperty({
    description: 'Always "ok" — reaching the handler is the check',
    example: "ok",
    type: String,
  })
  status!: string;

  @ApiProperty({
    description:
      'The commit the running image was built from; "dev" outside an image CI built',
    example: "5bc4c0a0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70",
    type: String,
  })
  commit!: string;

  @ApiProperty({
    description:
      "When the probe answered, as an ISO 8601 UTC instant. Distinct from the envelope's own `timestamp`, though the two are produced microseconds apart.",
    example: "2026-02-05T10:00:00.000Z",
    type: String,
  })
  timestamp!: string;
}
