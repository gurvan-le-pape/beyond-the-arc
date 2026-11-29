// src/backend/modules/players/dto/players.response.dto.ts
import { Category, Gender, MatchStatus, Position } from "@common/constants";
import {
  BoxScoreLineDto,
  ClubRefDto,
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
 * Club reference embedded in a match-history team.
 */
export class HistoryClubRefDto {
  @ApiProperty({ description: "Club ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({
    description: "Club name",
    example: "AS Monaco Basket",
    type: String,
  })
  name!: string;
}

/**
 * Team reference embedded in a match-history entry.
 */
export class HistoryTeamRefDto {
  @ApiProperty({ description: "Team ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Team number", example: 1, type: Number })
  number!: number;

  @ApiProperty({ description: "Club information", type: HistoryClubRefDto })
  club!: HistoryClubRefDto;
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
 * Match history entry for a player.
 */
export class MatchHistoryDto {
  @ApiProperty({
    description: "Match ID",
    example: 1,
    type: Number,
  })
  id!: number;

  @ApiProperty({
    description: "Tip-off instant, as an ISO 8601 UTC timestamp",
    example: "2024-02-05T19:00:00Z",
    type: String,
  })
  startsAt!: Date;

  @ApiProperty({
    description: "Home team information",
    type: HistoryTeamRefDto,
  })
  homeTeam!: HistoryTeamRefDto;

  @ApiProperty({
    description: "Away team information",
    type: HistoryTeamRefDto,
  })
  awayTeam!: HistoryTeamRefDto;

  @ApiProperty({
    description: "Where the match is in its lifecycle",
    example: MatchStatus.COMPLETED,
    enum: MatchStatus,
  })
  status!: MatchStatus;

  @ApiProperty({
    description: "Home team score",
    example: 85,
    type: Number,
    nullable: true,
  })
  homeTeamScore!: number | null;

  @ApiProperty({
    description: "Away team score",
    example: 72,
    type: Number,
    nullable: true,
  })
  awayTeamScore!: number | null;

  @ApiProperty({
    description: "Player and their statistics for this match",
    type: PlayerMatchEntryDto,
  })
  player!: PlayerMatchEntryDto;
}

/**
 * Aggregated career totals and per-game averages for a player, summed over
 * their match history. Per-game values are rounded to one decimal.
 */
export class PlayerCareerStatsDto {
  @ApiProperty({ description: "Games played", example: 24, type: Number })
  gamesPlayed!: number;

  @ApiProperty({ description: "Total points", example: 372, type: Number })
  points!: number;

  @ApiProperty({
    description: "Total rebounds (offensive + defensive)",
    example: 168,
    type: Number,
  })
  rebounds!: number;

  @ApiProperty({ description: "Total assists", example: 96, type: Number })
  assists!: number;

  @ApiProperty({ description: "Total steals", example: 41, type: Number })
  steals!: number;

  @ApiProperty({ description: "Total blocks", example: 18, type: Number })
  blocks!: number;

  @ApiProperty({ description: "Total turnovers", example: 55, type: Number })
  turnovers!: number;

  @ApiProperty({
    description: "Total personal fouls",
    example: 62,
    type: Number,
  })
  fouls!: number;

  @ApiProperty({ description: "Points per game", example: 15.5, type: Number })
  pointsPerGame!: number;

  @ApiProperty({ description: "Rebounds per game", example: 7, type: Number })
  reboundsPerGame!: number;

  @ApiProperty({ description: "Assists per game", example: 4, type: Number })
  assistsPerGame!: number;

  @ApiProperty({ description: "Steals per game", example: 1.7, type: Number })
  stealsPerGame!: number;

  @ApiProperty({ description: "Blocks per game", example: 0.8, type: Number })
  blocksPerGame!: number;

  @ApiProperty({
    description: "Turnovers per game",
    example: 2.3,
    type: Number,
  })
  turnoversPerGame!: number;

  @ApiProperty({ description: "Fouls per game", example: 2.6, type: Number })
  foulsPerGame!: number;
}

/**
 * Player match history with aggregated career stats.
 */
export class PlayerMatchHistoryResponseDto {
  @ApiProperty({
    description: "Match history entries, ordered by date (most recent first)",
    type: [MatchHistoryDto],
  })
  matches!: MatchHistoryDto[];

  @ApiProperty({
    description: "Aggregated career totals and per-game averages",
    type: PlayerCareerStatsDto,
  })
  career!: PlayerCareerStatsDto;
}
