// apps/backend/modules/matches/dto/matches.query.dto.ts
import { MAX_SEARCH_LENGTH } from "@common/constants";
import { CompetitionScopeQueryDto } from "@common/dto";
import { applyDecorators } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from "class-validator";

/**
 * A day's schema in the OpenAPI document. `pattern` is stated explicitly
 * because the @nestjs/swagger CLI plugin's classValidatorShim derives it from
 * the source text of the @Matches argument — for a RegExp literal that text
 * carries the surrounding slashes, which is not a valid JSON Schema pattern.
 */
const DATE_SCHEMA = {
  example: "2024-02-05",
  type: String,
  pattern: String.raw`^\d{4}-\d{2}-\d{2}$`,
} as const;

/**
 * A competition day, `YYYY-MM-DD`. The pattern accepts 2026-02-30; strict
 * ISO 8601 checks the day exists, so an impossible date is a 400 here rather
 * than an Invalid Date in the query.
 */
function IsCompetitionDate(): PropertyDecorator {
  return applyDecorators(
    IsString({ message: "date must be a string" }),
    Matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: "date must be in YYYY-MM-DD format",
    }),
    IsISO8601({ strict: true }, { message: "date must be a calendar date" }),
  );
}

/**
 * Query parameters for filtering and paginating matches.
 */
export class GetMatchesQueryDto extends CompetitionScopeQueryDto {
  @ApiPropertyOptional({
    description: "Division number to filter matches",
    example: 1,
    type: Number,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  division?: number;

  @ApiPropertyOptional({
    description: "Pool ID to filter matches",
    example: 1,
    type: Number,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  poolId?: number;

  @ApiPropertyOptional({
    description: "Matchday number",
    example: 1,
    type: Number,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  matchday?: number;

  @ApiPropertyOptional({
    description: "Date filter (YYYY-MM-DD format)",
    ...DATE_SCHEMA,
  })
  @IsOptional()
  @IsCompetitionDate()
  date?: string;

  @ApiPropertyOptional({
    description: "Search by club name (case-insensitive partial match)",
    example: "Paris",
    type: String,
    maxLength: MAX_SEARCH_LENGTH,
  })
  @IsOptional()
  @IsString({ message: "search must be a string" })
  @MaxLength(MAX_SEARCH_LENGTH)
  search?: string;
}

/**
 * Query parameters for one competition day's matches, grouped by championship
 * and paginated by championship.
 */
export class GetMatchDayQueryDto extends CompetitionScopeQueryDto {
  @ApiProperty({
    description:
      "The competition day (YYYY-MM-DD), in the competition's time zone (Europe/Paris)",
    ...DATE_SCHEMA,
  })
  @IsCompetitionDate()
  date!: string;
}

/** Query parameters for the competition days around a date. */
export class GetMatchDaysQueryDto {
  @ApiProperty({
    description:
      "The day to look around (YYYY-MM-DD), in the competition's time zone (Europe/Paris)",
    ...DATE_SCHEMA,
  })
  @IsCompetitionDate()
  date!: string;
}
