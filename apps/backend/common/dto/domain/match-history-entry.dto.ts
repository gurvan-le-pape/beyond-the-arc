// apps/backend/common/dto/domain/match-history-entry.dto.ts
import { MatchStatus } from "@common/constants";
import { ApiProperty } from "@nestjs/swagger";

import { TeamRefDto } from "./team-ref.dto";

/**
 * One match in a team's or a player's history: when it was, who played and
 * how it ended. Each history adds its own fields.
 */
export class MatchHistoryEntryDto {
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
    type: TeamRefDto,
  })
  homeTeam!: TeamRefDto;

  @ApiProperty({
    description: "Away team information",
    type: TeamRefDto,
  })
  awayTeam!: TeamRefDto;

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
}
