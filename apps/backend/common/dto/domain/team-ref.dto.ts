// apps/backend/common/dto/domain/team-ref.dto.ts
import { ApiProperty } from "@nestjs/swagger";

/** A club named in a team reference, a box score or a committee's club list. */
export class ClubNameRefDto {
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
 * A team as other responses name it: a match-history side, a box-score
 * player's team, or an event player's team. A team is its club's numbered
 * entry, so the club comes with it.
 */
export class TeamRefDto {
  @ApiProperty({ description: "Team ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Team number", example: 1, type: Number })
  number!: number;

  @ApiProperty({ description: "Club information", type: ClubNameRefDto })
  club!: ClubNameRefDto;
}
