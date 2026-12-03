// src/backend/modules/teams/dto/teams.response.dto.ts
import { Category, Gender } from "@common/constants";
import {
  ClubRefDto,
  MatchHistoryEntryDto,
  PlayerCareerStatsDto,
  PlayerSummaryDto,
  PoolRefDto,
} from "@common/dto";
import { ApiProperty } from "@nestjs/swagger";

/**
 * Response DTO for a team entity.
 */
export class TeamResponseDto {
  @ApiProperty({
    description: "Unique team identifier",
    example: 1,
    type: Number,
  })
  id!: number;

  @ApiProperty({
    description: "Team number",
    example: 1,
    type: Number,
  })
  number!: number;

  @ApiProperty({
    description: "Club ID this team belongs to",
    example: 1,
    type: Number,
  })
  clubId!: number;

  @ApiProperty({
    description: "Season this team's entry belongs to",
    example: "2025-2026",
    type: String,
  })
  seasonYear!: string;

  @ApiProperty({
    description: "Age category",
    example: "U18",
    enum: Category,
  })
  category!: Category;

  @ApiProperty({
    description: "Gender category",
    example: Gender.MALE,
    enum: Gender,
  })
  gender!: Gender;

  @ApiProperty({
    description: "Pool ID",
    example: 1,
    type: Number,
  })
  poolId!: number;

  @ApiProperty({
    description: "Club information",
    type: ClubRefDto,
  })
  club!: ClubRefDto;

  @ApiProperty({
    description: "Pool information",
    type: PoolRefDto,
  })
  pool!: PoolRefDto;
}

/**
 * Match history entry for a team: the shared entry, plus whether the match was
 * forfeited.
 */
export class TeamMatchHistoryDto extends MatchHistoryEntryDto {
  @ApiProperty({
    description:
      "Whether the match was forfeited; the side that forfeited scored 0",
    example: false,
    type: Boolean,
  })
  forfeit!: boolean;
}

/**
 * Aggregated season totals for a team: the same counting totals and per-game
 * averages as a player's career, summed over the team's players, plus the
 * number of distinct players who appeared for the team.
 */
export class TeamSeasonStatsDto extends PlayerCareerStatsDto {
  @ApiProperty({
    description: "Number of distinct players who appeared for the team",
    example: 14,
    type: Number,
  })
  players!: number;
}

/**
 * A team's matches. The season stats are on the team itself.
 */
export class TeamMatchHistoryResponseDto {
  @ApiProperty({
    description: "Match history entries, ordered by date (most recent first)",
    type: [TeamMatchHistoryDto],
  })
  matches!: TeamMatchHistoryDto[];
}

/**
 * A roster player with their season totals and per-game averages. The season is
 * the player's whole stat history, since a player belongs to one season-specific
 * team.
 */
export class TeamRosterPlayerDto extends PlayerSummaryDto {
  @ApiProperty({
    description: "Season totals and per-game averages",
    type: PlayerCareerStatsDto,
  })
  seasonStats!: PlayerCareerStatsDto;
}

/**
 * Detailed team response with its roster and season stats.
 */
export class TeamDetailResponseDto extends TeamResponseDto {
  @ApiProperty({ description: "Team players", type: [TeamRosterPlayerDto] })
  players!: TeamRosterPlayerDto[];

  @ApiProperty({
    description: "Aggregated season totals and per-game averages",
    type: TeamSeasonStatsDto,
  })
  seasonStats!: TeamSeasonStatsDto;
}
