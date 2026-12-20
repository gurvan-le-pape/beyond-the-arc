// apps/backend/common/dto/domain/box-score-line.dto.ts
import { ApiProperty } from "@nestjs/swagger";

import { ReboundsDto } from "./rebounds.dto";

/**
 * One player's line in a match's box score, as parseBoxScoreLine in
 * common/utils produces it. Every field is non-nullable: parseBoxScoreLine
 * rejects a stored line missing any of them.
 */
export class BoxScoreLineDto {
  @ApiProperty({
    description: "Points scored",
    example: 15,
    type: Number,
  })
  points!: number;

  @ApiProperty({
    description: "Personal fouls",
    example: 2,
    type: Number,
  })
  fouls!: number;

  @ApiProperty({
    description: "Three-pointers made",
    example: 2,
    type: Number,
  })
  threePointsMade!: number;

  @ApiProperty({
    description: "Three-pointers attempted",
    example: 5,
    type: Number,
  })
  threePointsAttempted!: number;

  @ApiProperty({
    description: "Two-point shots (interior) made",
    example: 3,
    type: Number,
  })
  twoPointsIntMade!: number;

  @ApiProperty({
    description: "Two-point shots (interior) attempted",
    example: 6,
    type: Number,
  })
  twoPointsIntAttempted!: number;

  @ApiProperty({
    description: "Two-point shots (exterior) made",
    example: 1,
    type: Number,
  })
  twoPointsExtMade!: number;

  @ApiProperty({
    description: "Two-point shots (exterior) attempted",
    example: 3,
    type: Number,
  })
  twoPointsExtAttempted!: number;

  @ApiProperty({
    description: "Free throws made",
    example: 4,
    type: Number,
  })
  freeThrowsMade!: number;

  @ApiProperty({
    description: "Free throws attempted",
    example: 5,
    type: Number,
  })
  freeThrowsAttempted!: number;

  @ApiProperty({
    description: "Assists",
    example: 7,
    type: Number,
  })
  assists!: number;

  @ApiProperty({
    description: "Turnovers",
    example: 3,
    type: Number,
  })
  turnovers!: number;

  @ApiProperty({
    description: "Rebounds breakdown",
    type: ReboundsDto,
  })
  rebounds!: ReboundsDto;

  @ApiProperty({
    description: "Steals",
    example: 2,
    type: Number,
  })
  steals!: number;

  @ApiProperty({
    description: "Blocks",
    example: 1,
    type: Number,
  })
  blocks!: number;

  @ApiProperty({
    // Keeps the stored field's name (each box-score line's
    // `playtime_intervals`) rather than gaining a `Seconds` suffix, so both
    // sides of the same value carry one name; see naming.md.
    description:
      "Intervals the player was on court, as [start, end] pairs of seconds from tip-off",
    example: [
      [0, 600],
      [1200, 2400],
    ],
    type: "array",
    items: { type: "array", items: { type: "number" } },
  })
  playtimeIntervals!: [number, number][];
}
