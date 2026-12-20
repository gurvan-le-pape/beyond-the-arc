// apps/backend/common/dto/api/paginated-response.dto.ts
import { ApiHideProperty, ApiProperty } from "@nestjs/swagger";

/**
 * Generic pagination envelope for list endpoints.
 *
 * `items` is left out of this schema: its element type is a generic
 * parameter, which neither the swagger plugin nor decorators can resolve, so
 * `ApiEnvelopePage` adds it per endpoint. Any `items` here would be
 * intersected with that one, and the frontend's generated type for an
 * intersection of two array types reads its elements as the first one's:
 * a placeholder element would replace every endpoint's item type. Hiding it
 * also stops the plugin from inferring a self-referential schema (which
 * crashes SwaggerModule.createDocument at startup).
 */
export class PaginatedResponseDto<T> {
  @ApiHideProperty()
  items!: T[];

  @ApiProperty({ description: "Total number of items", example: 120 })
  total!: number;

  @ApiProperty({ description: "Current page (1-based)", example: 1 })
  page!: number;

  @ApiProperty({ description: "Items per page", example: 50 })
  limit!: number;

  @ApiProperty({ description: "Total number of pages", example: 3 })
  totalPages!: number;
}
