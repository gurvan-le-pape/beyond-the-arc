// apps/backend/modules/matches/dto/matches.response.dto.ts
import {
  Category,
  CompetitionLevel,
  EventType,
  Gender,
  MatchStatus,
  Role,
} from "@common/constants";
import { BoxScoreLineDto, PlayerSummaryDto, TeamRefDto } from "@common/dto";
import { ApiProperty } from "@nestjs/swagger";

/**
 * Championship reference embedded in a match's pool.
 */
export class MatchChampionshipRefDto {
  @ApiProperty({ description: "Championship ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Age category", example: "U18", enum: Category })
  category!: Category;

  @ApiProperty({ description: "Gender", example: Gender.MALE, enum: Gender })
  gender!: Gender;

  @ApiProperty({
    description: "Competition level",
    example: CompetitionLevel.REGIONAL,
    enum: CompetitionLevel,
  })
  level!: CompetitionLevel;

  @ApiProperty({ description: "Division number", example: 1, type: Number })
  division!: number;

  @ApiProperty({
    description: "Season year (e.g., 2024-2025)",
    example: "2024-2025",
    type: String,
  })
  seasonYear!: string;

  @ApiProperty({
    description:
      "Name of the organising league's region, as written in the reference data; null for a national championship",
    example: "Auvergne-Rhône-Alpes",
    type: String,
    nullable: true,
  })
  regionName!: string | null;

  @ApiProperty({
    description:
      "Name of the organising committee's department, as written in the reference data; null unless departmental",
    example: "Ain",
    type: String,
    nullable: true,
  })
  departmentName!: string | null;
}

/**
 * Pool reference embedded in a match.
 */
export class MatchPoolRefDto {
  @ApiProperty({ description: "Pool ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Pool letter", example: "A", type: String })
  letter!: string;

  @ApiProperty({
    description: "Championship the pool belongs to",
    type: MatchChampionshipRefDto,
  })
  championship!: MatchChampionshipRefDto;
}

/**
 * Club reference embedded in a match team.
 */
export class MatchClubRefDto {
  @ApiProperty({ description: "Club ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({
    description: "Club name",
    example: "AS Monaco Basket",
    type: String,
  })
  name!: string;

  @ApiProperty({ description: "Committee ID", example: 1, type: Number })
  committeeId!: number;

  @ApiProperty({ description: "League ID", example: 1, type: Number })
  leagueId!: number;
}

/**
 * Team reference embedded in a match.
 */
export class MatchTeamRefDto {
  @ApiProperty({ description: "Team ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({ description: "Team number", example: 1, type: Number })
  number!: number;

  @ApiProperty({ description: "Club information", type: MatchClubRefDto })
  club!: MatchClubRefDto;
}

/**
 * One period's points per side.
 */
export class PeriodScoreDto {
  @ApiProperty({
    description:
      "1–4 for the quarters, 5 for the first overtime, 6 for the second, and so on",
    example: 1,
    type: Number,
  })
  period!: number;

  @ApiProperty({
    description: "Home team's points in the period",
    example: 21,
    type: Number,
  })
  home!: number;

  @ApiProperty({
    description: "Away team's points in the period",
    example: 18,
    type: Number,
  })
  away!: number;
}

/**
 * Response DTO for a match entity (list view).
 */
export class MatchResponseDto {
  @ApiProperty({
    description: "Unique match identifier",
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
    description: "Matchday number",
    example: 1,
    type: Number,
  })
  matchday!: number;

  @ApiProperty({
    description: "Pool information",
    type: MatchPoolRefDto,
  })
  pool!: MatchPoolRefDto;

  @ApiProperty({
    description: "Home team information",
    type: MatchTeamRefDto,
  })
  homeTeam!: MatchTeamRefDto;

  @ApiProperty({
    description: "Away team information",
    type: MatchTeamRefDto,
  })
  awayTeam!: MatchTeamRefDto;

  @ApiProperty({
    description: "Where the match is in its lifecycle",
    example: MatchStatus.COMPLETED,
    enum: MatchStatus,
  })
  status!: MatchStatus;

  @ApiProperty({
    description:
      "Home team score: null before tip-off, the score so far while the match is live (added up from its events), the final score once completed",
    example: 85,
    type: Number,
    nullable: true,
  })
  homeTeamScore!: number | null;

  @ApiProperty({
    description:
      "Away team score: null before tip-off, the score so far while the match is live (added up from its events), the final score once completed",
    example: 72,
    type: Number,
    nullable: true,
  })
  awayTeamScore!: number | null;

  @ApiProperty({
    description: "Whether the match was forfeited",
    example: false,
    type: Boolean,
  })
  forfeit!: boolean;

  @ApiProperty({
    description: "Whether the match went to overtime",
    example: false,
    type: Boolean,
  })
  overtime!: boolean;

  @ApiProperty({
    description:
      "Each period's points, in order: Q1–Q4, then each overtime. While the match is live, each period begun, the current one so far. Empty before tip-off, and for a forfeit.",
    type: [PeriodScoreDto],
  })
  periodScores!: PeriodScoreDto[];
}

/**
 * A player's box-score line in one match, plus the time on court computed
 * from its intervals.
 */
export class PlayerStatsDto extends BoxScoreLineDto {
  @ApiProperty({
    description: "Total time on court, in seconds",
    example: 1200,
    type: Number,
  })
  playtimeSeconds!: number;
}

/**
 * Player information with team details.
 */
export class PlayerWithTeamDto extends PlayerSummaryDto {
  @ApiProperty({
    description: "Team information",
    type: TeamRefDto,
  })
  team!: TeamRefDto;
}

/**
 * Player with their statistics.
 */
export class PlayerWithStatsDto {
  @ApiProperty({
    description: "Player information",
    type: PlayerWithTeamDto,
  })
  player!: PlayerWithTeamDto;

  @ApiProperty({
    description: "Player statistics for this match",
    type: PlayerStatsDto,
  })
  stats!: PlayerStatsDto;
}

/**
 * Aggregated team totals for a single match. Made/attempted are pre-formatted
 * "made/attempted" strings, percentages are numbers out of 100 (null when
 * there were no attempts), and counting stats are raw numbers.
 */
export class TeamMatchStatsDto {
  @ApiProperty({
    description: "Field goals made/attempted",
    example: "25/58",
    type: String,
  })
  fieldGoals!: string;

  @ApiProperty({
    description:
      "Field goal percentage out of 100, null when there were no attempts",
    example: 43,
    type: Number,
    nullable: true,
  })
  fieldGoalPercentage!: number | null;

  @ApiProperty({
    description: "Three-pointers made/attempted",
    example: "8/22",
    type: String,
  })
  threePointers!: string;

  @ApiProperty({
    description:
      "Three-point percentage out of 100, null when there were no attempts",
    example: 36,
    type: Number,
    nullable: true,
  })
  threePointPercentage!: number | null;

  @ApiProperty({
    description: "Free throws made/attempted",
    example: "14/18",
    type: String,
  })
  freeThrows!: string;

  @ApiProperty({
    description:
      "Free throw percentage out of 100, null when there were no attempts",
    example: 78,
    type: Number,
    nullable: true,
  })
  freeThrowPercentage!: number | null;

  @ApiProperty({ description: "Total rebounds", example: 38, type: Number })
  reboundsTotal!: number;

  @ApiProperty({
    description: "Offensive rebounds",
    example: 11,
    type: Number,
  })
  reboundsOffensive!: number;

  @ApiProperty({
    description: "Defensive rebounds",
    example: 27,
    type: Number,
  })
  reboundsDefensive!: number;

  @ApiProperty({ description: "Assists", example: 17, type: Number })
  assists!: number;

  @ApiProperty({ description: "Steals", example: 6, type: Number })
  steals!: number;

  @ApiProperty({ description: "Blocks", example: 3, type: Number })
  blocks!: number;

  @ApiProperty({ description: "Turnovers", example: 12, type: Number })
  turnovers!: number;

  @ApiProperty({ description: "Personal fouls", example: 19, type: Number })
  fouls!: number;

  @ApiProperty({
    description: "Points scored in the paint (interior two-pointers x2)",
    example: 30,
    type: Number,
  })
  pointsInPaint!: number;
}

/**
 * Match player statistics response.
 */
export class MatchPlayerStatsResponseDto {
  @ApiProperty({
    description: "Home team ID",
    example: 1,
    type: Number,
  })
  homeTeamId!: number;

  @ApiProperty({
    description: "Away team ID",
    example: 2,
    type: Number,
  })
  awayTeamId!: number;

  @ApiProperty({
    description: "Player statistics for both teams",
    type: [PlayerWithStatsDto],
  })
  stats!: PlayerWithStatsDto[];

  @ApiProperty({
    description: "Aggregated totals for the home team",
    type: TeamMatchStatsDto,
  })
  homeTeamStats!: TeamMatchStatsDto;

  @ApiProperty({
    description: "Aggregated totals for the away team",
    type: TeamMatchStatsDto,
  })
  awayTeamStats!: TeamMatchStatsDto;
}

/**
 * Player involved in a match event.
 */
export class EventPlayerDto {
  @ApiProperty({ description: "Player ID", example: 1, type: Number })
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

  @ApiProperty({ description: "Team information", type: TeamRefDto })
  team!: TeamRefDto;
}

/**
 * Match event player information.
 */
export class MatchEventPlayerDto {
  @ApiProperty({
    description: "Player role in the event",
    example: Role.SHOOTER,
    enum: Role,
  })
  role!: Role;

  @ApiProperty({
    description: "Player information",
    type: EventPlayerDto,
  })
  player!: EventPlayerDto;
}

/**
 * Where a shot was taken from, in half-court metres.
 *
 * The frame: the origin is the baseline corner, `x` runs across the court's
 * 15 m width and `y` from the baseline towards half-court over 14 m.
 * The basket is at `x` 7.5, `y` 1.575. Measured on production, real shots fall
 * in x 0.23–14.98 and y 1.61–8.73.
 *
 * The fields are not `xMeters`/`yMeters`. A unit suffix would state half of
 * what is missing and the less important half — a coordinate is meaningless
 * without its origin, and no suffix can carry that.
 */
export class ShotLocationDto {
  @ApiProperty({
    description: "Metres across the court from the baseline corner (0–15)",
    example: 5.5,
    type: Number,
  })
  x!: number;

  @ApiProperty({
    description: "Metres from the baseline towards half-court (0–14)",
    example: 3.2,
    type: Number,
  })
  y!: number;
}

/**
 * One shot on a team's or player's season shot chart: where it was taken and
 * whether it went in. The chart needs nothing else, so this carries
 * nothing else — not the event's players or clubs, which made the full event
 * ~470 bytes against ~55 for this.
 */
export class ShotDto extends ShotLocationDto {
  @ApiProperty({
    description:
      "Whether the shot went in: a made shot or an and-one. A missed, blocked or fouled attempt is not.",
    example: true,
    type: Boolean,
  })
  made!: boolean;
}

/**
 * Match event response.
 */
export class MatchEventDto {
  @ApiProperty({ description: "Event ID", example: 1, type: Number })
  id!: number;

  @ApiProperty({
    description: "Event type",
    example: EventType.MADE_LAYUP,
    enum: EventType,
  })
  eventType!: EventType;

  @ApiProperty({
    description:
      "Instant the event occurred, as an ISO 8601 UTC timestamp: wall-clock time, which runs on through stoppages and breaks. For the time on the game clock, read `period`, `secondsLeft` and `gameSeconds`.",
    example: "2024-02-05T19:02:00.000Z",
    type: String,
  })
  occurredAt!: Date;

  @ApiProperty({
    description:
      "Period the event belongs to: 1–4 for the quarters, 5 for the first overtime, 6 for the second, and so on. A `quarter_end` event belongs to the period it closes.",
    example: 2,
    type: Number,
  })
  period!: number;

  @ApiProperty({
    description:
      "Game-clock time left in the event's period, in whole seconds, as a scoreboard counts it down: 600 at tip-off, 0 on the buzzer. Quarters last 600 s and overtimes 300 s.",
    example: 412,
    type: Number,
  })
  secondsLeft!: number;

  @ApiProperty({
    description:
      "Game-clock time from tip-off to the event, in whole seconds: the time played, not the time elapsed, so it stands still through stoppages and breaks. A period's buzzer is at `gameSeconds + secondsLeft` for any event in it.",
    example: 788,
    type: Number,
  })
  gameSeconds!: number;

  @ApiProperty({
    description: "Players involved in the event",
    type: [MatchEventPlayerDto],
  })
  players!: MatchEventPlayerDto[];

  @ApiProperty({
    description:
      "ID of the team the event belongs to when no player does: the team that called a `timeout`. Null on every other event, whose team is its players'.",
    example: null,
    type: Number,
    nullable: true,
  })
  teamId!: number | null;

  @ApiProperty({
    description: "Shot location (if applicable)",
    type: ShotLocationDto,
    nullable: true,
  })
  shotLocation!: ShotLocationDto | null;
}

/**
 * Detailed match response with events.
 */
export class MatchDetailResponseDto extends MatchResponseDto {
  @ApiProperty({
    description: "Match events",
    type: [MatchEventDto],
  })
  matchEvents!: MatchEventDto[];
}

/** One championship's matches of a competition day. */
export class ChampionshipMatchesDto {
  @ApiProperty({
    description: "The championship",
    type: MatchChampionshipRefDto,
  })
  championship!: MatchChampionshipRefDto;

  @ApiProperty({
    description:
      "Its matches of the day, by pool letter, then tip-off, then id; a live match with its score so far",
    type: [MatchResponseDto],
  })
  matches!: MatchResponseDto[];
}

/** The competition days with a match, nearest to a date on either side. */
export class MatchDaysResponseDto {
  @ApiProperty({
    description:
      "The latest day before the date with a match (YYYY-MM-DD, Europe/Paris); null when there is none",
    example: "2026-12-13",
    type: String,
    nullable: true,
  })
  previous!: string | null;

  @ApiProperty({
    description:
      "The earliest day after the date with a match (YYYY-MM-DD, Europe/Paris); null when there is none",
    example: "2026-12-19",
    type: String,
    nullable: true,
  })
  next!: string | null;
}
