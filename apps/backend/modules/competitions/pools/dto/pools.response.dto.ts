// apps/backend/modules/competitions/pools/dto/pools.response.dto.ts
import { ApiProperty } from "@nestjs/swagger";

import { FORM_LENGTH, FormResult } from "../recent-form";

/**
 * A pool that played in the most recent completed round.
 */
export class RecentPoolResponseDto {
  @ApiProperty({
    description: "Unique pool identifier",
    example: 1,
    type: Number,
  })
  id!: number;

  @ApiProperty({
    description: "Pool letter designation",
    example: "A",
    type: String,
  })
  letter!: string;

  @ApiProperty({
    description: "Associated championship ID",
    example: 1,
    type: Number,
  })
  championshipId!: number;

  @ApiProperty({
    description: "Number of matchdays in this pool",
    example: 10,
    type: Number,
  })
  nbMatchdays!: number;

  @ApiProperty({
    description: "Matchday this pool played in the most recent round",
    example: 4,
    type: Number,
  })
  matchday!: number;

  @ApiProperty({
    description:
      "Tip-off instant of the most recent round, as an ISO 8601 UTC timestamp",
    example: "2026-10-17T20:00:00Z",
    type: String,
  })
  playedAt!: Date;
}

/** One game of a team's recent form. */
export class FormGameDto {
  @ApiProperty({ description: "The match", example: 4021, type: Number })
  matchId!: number;

  @ApiProperty({
    description:
      "How it went for the team: W for a win, L for a loss, F for a forfeit",
    enum: Object.values(FormResult),
    example: "W",
  })
  result!: FormResult;
}

/**
 * Response DTO for a team's row in its pool's standings.
 */
export class StandingRowDto {
  @ApiProperty({
    description: "Team ID",
    example: 5,
    type: Number,
  })
  teamId!: number;

  @ApiProperty({
    description: "Position in the pool standings",
    example: 1,
    type: Number,
  })
  rank!: number;

  @ApiProperty({
    description: "Team number within the club",
    example: 1,
    type: Number,
  })
  teamNumber!: number;

  @ApiProperty({
    description: "Club name",
    example: "AS Monaco Basket",
    type: String,
  })
  clubName!: string;

  @ApiProperty({
    description: "Total points earned",
    example: 12,
    type: Number,
  })
  points!: number;

  @ApiProperty({
    description: "Number of games played",
    example: 8,
    type: Number,
  })
  gamesPlayed!: number;

  @ApiProperty({
    description: "Number of games won",
    example: 6,
    type: Number,
  })
  gamesWon!: number;

  @ApiProperty({
    description: "Number of games lost",
    example: 2,
    type: Number,
  })
  gamesLost!: number;

  @ApiProperty({
    description: "Number of games forfeited",
    example: 0,
    type: Number,
  })
  gamesForfeited!: number;

  @ApiProperty({
    description: "Total points scored",
    example: 645,
    type: Number,
  })
  pointsFor!: number;

  @ApiProperty({
    description: "Total points conceded",
    example: 580,
    type: Number,
  })
  pointsAgainst!: number;

  @ApiProperty({
    description: "Point difference (pointsFor - pointsAgainst)",
    example: 65,
    type: Number,
  })
  pointDifference!: number;

  @ApiProperty({
    description: `The team's last ${FORM_LENGTH} games in the pool, oldest first. Shorter early in the season, empty before the team's first game.`,
    type: [FormGameDto],
  })
  form!: FormGameDto[];
}

/**
 * A team's row in its pool's table as it stands: each match being played
 * counted as if it ended at its current score, a tied one not counted.
 */
export class LiveStandingRowDto extends StandingRowDto {
  @ApiProperty({
    description:
      "The team's rank in the official table, which counts completed matches only; the rank above is as it stands",
    example: 4,
    type: Number,
  })
  officialRank!: number;

  @ApiProperty({
    description: "Whether the team is in a match being played",
    example: true,
    type: Boolean,
  })
  isPlaying!: boolean;
}
