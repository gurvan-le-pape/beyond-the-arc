// apps/backend/modules/organizations/clubs/dto/clubs.response.dto.ts
import { Category, Gender } from "@common/constants";
import { PoolRefDto } from "@common/dto";
import { ApiProperty } from "@nestjs/swagger";

/**
 * Basic club information DTO — the shape of every list response.
 *
 * No contact details: a club's phone and email are mostly a volunteer's own,
 * and FFBB publishes them on the page the detail endpoint's `ffbbUrl` links to.
 */
export class ClubBasicResponseDto {
  @ApiProperty({ description: "Club ID", example: 1 })
  id!: number;

  @ApiProperty({ description: "Club name", example: "AS Monaco Basket" })
  name!: string;

  @ApiProperty({
    description: "City",
    example: "Monaco",
    type: String,
    nullable: true,
  })
  city!: string | null;

  @ApiProperty({
    description: "ZIP code",
    example: "98000",
    type: String,
    nullable: true,
  })
  zipCode!: string | null;

  @ApiProperty({
    description: "Latitude",
    example: 43.7384,
    type: Number,
    nullable: true,
  })
  latitude!: number | null;

  @ApiProperty({
    description: "Longitude",
    example: 7.4246,
    type: Number,
    nullable: true,
  })
  longitude!: number | null;

  @ApiProperty({
    description: "Committee ID",
    example: 1,
  })
  committeeId!: number;

  @ApiProperty({
    description: "League ID",
    example: 1,
  })
  leagueId!: number;
}

/**
 * A team's row in its pool's standings.
 */
export class TeamStandingDto {
  @ApiProperty({
    description: "Position in pool standings",
    example: 1,
    type: Number,
  })
  rank!: number;

  @ApiProperty({
    description: "Total number of teams in the pool",
    example: 8,
    type: Number,
  })
  poolSize!: number;

  @ApiProperty({ description: "Points earned", example: 12, type: Number })
  points!: number;

  @ApiProperty({ description: "Games played", example: 8, type: Number })
  gamesPlayed!: number;

  @ApiProperty({ description: "Games won", example: 6, type: Number })
  gamesWon!: number;

  @ApiProperty({ description: "Games lost", example: 2, type: Number })
  gamesLost!: number;

  @ApiProperty({
    description: "Games forfeited: lost by not playing, for no points",
    example: 0,
    type: Number,
  })
  gamesForfeited!: number;

  @ApiProperty({ description: "Point difference", example: 45, type: Number })
  pointDifference!: number;

  @ApiProperty({ description: "Pool ID", example: 1, type: Number })
  poolId!: number;
}

/**
 * One of a club's teams, ranked in its pool as it stands: each match being
 * played counted at its current score, a tied one for neither team.
 */
export class ClubTeamStandingDto extends TeamStandingDto {
  @ApiProperty({ description: "Team ID", example: 42, type: Number })
  teamId!: number;

  @ApiProperty({
    description:
      "Position in the official pool standings, completed matches only; differs from rank while a match of the pool is being played",
    example: 2,
    type: Number,
  })
  officialRank!: number;

  @ApiProperty({
    description: "Whether the team is playing a match right now",
    example: false,
    type: Boolean,
  })
  isPlaying!: boolean;
}

/**
 * Team information for club details.
 */
export class TeamInfoDto {
  @ApiProperty({ description: "Team ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({
    description: "Team number within club",
    example: 1,
    type: Number,
  })
  number!: number;

  @ApiProperty({
    description: "Category",
    example: "U18",
    enum: Category,
  })
  category!: Category;

  @ApiProperty({
    description: "Gender",
    example: Gender.MALE,
    enum: Gender,
  })
  gender!: Gender;

  @ApiProperty({
    description: "Pool information",
    type: PoolRefDto,
  })
  pool!: PoolRefDto;

  @ApiProperty({
    description: "The team's row in its pool's standings",
    type: TeamStandingDto,
  })
  standing!: TeamStandingDto;
}

/**
 * The department a committee is named after, by name only.
 */
export class ClubCommitteeDepartmentDto {
  @ApiProperty({ description: "Department name", example: "Ain", type: String })
  name!: string;
}

/**
 * The committee a club belongs to: enough to link to it and name it by its
 * department.
 */
export class ClubCommitteeRefDto {
  @ApiProperty({ description: "Committee ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({
    description: "The department the committee is named after",
    type: ClubCommitteeDepartmentDto,
  })
  department!: ClubCommitteeDepartmentDto;
}

/**
 * Detailed club information including teams.
 */
export class ClubDetailedResponseDto {
  @ApiProperty({
    description: "Unique club identifier",
    example: 1,
    type: Number,
  })
  id!: number;

  @ApiProperty({
    description: "Club name",
    example: "AS Monaco Basket",
    type: String,
  })
  name!: string;

  @ApiProperty({
    description: "City",
    example: "Monaco",
    type: String,
    nullable: true,
  })
  city!: string | null;

  @ApiProperty({
    description: "Postal code",
    example: "98000",
    type: String,
    nullable: true,
  })
  zipCode!: string | null;

  @ApiProperty({
    description: "Street address",
    example: "1 Avenue des Papalins",
    type: String,
    nullable: true,
  })
  address!: string | null;

  @ApiProperty({
    description: "The departmental committee the club belongs to",
    type: ClubCommitteeRefDto,
  })
  committee!: ClubCommitteeRefDto;

  @ApiProperty({
    description:
      "The club's page on the FFBB competitions site, where its contact details are kept up to date",
    example:
      "https://competitions.ffbb.com/ligues/sud/comites/0013/clubs/sud0013011",
    type: String,
    nullable: true,
  })
  ffbbUrl!: string | null;

  @ApiProperty({
    description: "Teams belonging to this club",
    type: [TeamInfoDto],
  })
  teams!: TeamInfoDto[];
}

/** The clubs playing now. */
export class LiveClubsResponseDto {
  @ApiProperty({
    description:
      "IDs of the clubs with a team in a match being played, home or away, ascending",
    example: [12, 340, 1873],
    type: [Number],
  })
  clubIds!: number[];
}
