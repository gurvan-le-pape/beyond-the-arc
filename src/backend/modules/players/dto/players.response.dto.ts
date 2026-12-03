// src/backend/modules/players/dto/players.response.dto.ts
import { Category, Gender, Position } from "@common/constants";
import {
  BoxScoreLineDto,
  ClubRefDto,
  MatchHistoryEntryDto,
  PlayerCareerStatsDto,
  PlayerSummaryDto,
  PoolRefDto,
} from "@common/dto";
import { ApiProperty } from "@nestjs/swagger";

/**
 * Team information embedded in a player response.
 */
export class PlayerTeamDto {
  @ApiProperty({ description: "Team ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Team number", example: 1, type: Number })
  number!: number;

  @ApiProperty({ description: "Club ID", example: 1, type: Number })
  clubId!: number;

  @ApiProperty({ description: "Age category", example: "U18", enum: Category })
  category!: Category;

  @ApiProperty({ description: "Gender", example: Gender.MALE, enum: Gender })
  gender!: Gender;

  @ApiProperty({ description: "Club information", type: ClubRefDto })
  club!: ClubRefDto;

  @ApiProperty({
    description: "Current pool",
    type: PoolRefDto,
  })
  pool!: PoolRefDto;
}

/**
 * Response DTO for a player entity.
 */
export class PlayerResponseDto {
  @ApiProperty({
    description: "Unique player identifier",
    example: 1,
    type: Number,
  })
  id!: number;

  @ApiProperty({
    description: "Player name",
    example: "John Doe",
    type: String,
  })
  name!: string;

  @ApiProperty({
    description: "Player jersey number",
    example: 10,
    type: Number,
  })
  number!: number;

  @ApiProperty({
    description: "Player position",
    example: "PG",
    enum: Position,
  })
  position!: Position;

  @ApiProperty({
    description: "Player height in centimeters",
    example: 185,
    type: Number,
  })
  heightCm!: number;

  @ApiProperty({
    description: "Player weight in kilograms",
    example: 80,
    type: Number,
  })
  weightKg!: number;

  @ApiProperty({
    description: "Player birthdate, as a calendar date with no time",
    example: "2000-06-15",
    type: String,
    format: "date",
  })
  birthdate!: string;

  @ApiProperty({
    description: "Team ID this player belongs to",
    example: 1,
    type: Number,
  })
  teamId!: number;

  @ApiProperty({
    description: "Team information",
    type: PlayerTeamDto,
  })
  team!: PlayerTeamDto;
}

/**
 * Player identity and stats pair within a match-history entry.
 */
export class PlayerMatchEntryDto {
  @ApiProperty({ description: "Player information", type: PlayerSummaryDto })
  player!: PlayerSummaryDto;

  @ApiProperty({
    description: "Player statistics for this match",
    type: BoxScoreLineDto,
  })
  stats!: BoxScoreLineDto;
}

/**
 * Match history entry for a player: the shared entry, plus the player's line.
 * A forfeit has no box score, so it never appears here.
 */
export class PlayerMatchHistoryDto extends MatchHistoryEntryDto {
  @ApiProperty({
    description: "Player and their statistics for this match",
    type: PlayerMatchEntryDto,
  })
  player!: PlayerMatchEntryDto;
}

/**
 * A player's match history.
 */
export class PlayerMatchHistoryResponseDto {
  @ApiProperty({
    description: "Match history entries, ordered by date (most recent first)",
    type: [PlayerMatchHistoryDto],
  })
  matches!: PlayerMatchHistoryDto[];
}

/**
 * Detailed player response with their season stats. The season is the
 * player's whole stat history, since a player belongs to one season-specific
 * team.
 */
export class PlayerDetailResponseDto extends PlayerResponseDto {
  @ApiProperty({
    description: "Season totals and per-game averages",
    type: PlayerCareerStatsDto,
  })
  seasonStats!: PlayerCareerStatsDto;
}
