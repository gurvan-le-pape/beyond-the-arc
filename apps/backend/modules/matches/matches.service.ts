// apps/backend/modules/matches/matches.service.ts
import {
  Category,
  COMPETITION_TIME_ZONE,
  CompetitionLevel,
  EVENT_PLAYER_ROLES,
  EventType,
  Gender,
  MADE_SHOT_TYPES,
  MatchStatus,
  THREE_POINT_SHOT_TYPES,
} from "@common/constants";
import { PaginatedResponseDto } from "@common/dto";
import {
  andWhere,
  type BoxScoreLine,
  buildClubOrganizationWhere,
  buildPoolScopeWhere,
  byProminence,
  mapPlayerSummary,
  nameContains,
  parseBoxScore,
  resolvePagination,
  type StandingMatch,
  toPage,
} from "@common/utils";
import { Injectable, NotFoundException } from "@nestjs/common";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { PrismaService } from "prisma/prisma.service";

import { Prisma } from "../../prisma/generated/prisma/client";
import { aggregateTeamMatchStats } from "./aggregate-team-match-stats";
import type {
  GetMatchDayQueryDto,
  GetMatchDaysQueryDto,
  GetMatchesQueryDto,
} from "./dto/matches.query.dto";
import type {
  ChampionshipMatchesDto,
  MatchChampionshipRefDto,
  MatchDaysResponseDto,
  MatchDetailResponseDto,
  MatchEventDto,
  MatchPlayerStatsResponseDto,
  MatchResponseDto,
  PlayerWithStatsDto,
  ShotDto,
} from "./dto/matches.response.dto";
import {
  foldLiveScores,
  type LivePeriodRow,
  type LiveScore,
} from "./live-score";
import { gameSecondsOf, type MatchClock, matchClock } from "./match-period";

const MATCH_LIST_SELECT = {
  id: true,
  startsAt: true,
  matchday: true,
  homeTeam: {
    select: {
      id: true,
      number: true,
      pool: {
        select: {
          id: true,
          letter: true,
          championship: {
            select: {
              id: true,
              category: true,
              gender: true,
              level: true,
              division: true,
              seasonYear: true,
            },
          },
        },
      },
      club: {
        select: {
          id: true,
          name: true,
          committeeId: true,
          committee: {
            // The home team's committee names the championship's place: a
            // pool's teams share the organiser (see the championships service).
            select: {
              leagueId: true,
              departmentName: true,
              league: { select: { regionName: true } },
            },
          },
        },
      },
    },
  },
  awayTeam: {
    select: {
      id: true,
      number: true,
      club: {
        select: {
          id: true,
          name: true,
          committeeId: true,
          committee: {
            select: { leagueId: true },
          },
        },
      },
    },
  },
  status: true,
  homeTeamScore: true,
  awayTeamScore: true,
  forfeit: true,
  overtime: true,
  homePeriodScores: true,
  awayPeriodScores: true,
} as const;

/** What an event's `players` entry shows of a player. */
const EVENT_PLAYER_SELECT = {
  id: true,
  name: true,
  number: true,
  team: {
    select: {
      id: true,
      number: true,
      club: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} as const;

const MATCH_EVENT_SELECT = {
  id: true,
  eventType: true,
  occurredAt: true,
  period: true,
  clockSeconds: true,
  shotX: true,
  shotY: true,
  teamId: true,
  player: { select: EVENT_PLAYER_SELECT },
  otherPlayer: { select: EVENT_PLAYER_SELECT },
} as const;

/**
 * Chronological, with events that share an instant (a foul, its free throws,
 * the substitutions after them) in the simulator's order, which is the order
 * they were inserted in.
 */
const EVENT_ORDER: Prisma.MatchEventsOrderByWithRelationInput[] = [
  { occurredAt: "asc" },
  { id: "asc" },
];

/**
 * An event's place on the game clock: the one the live engine stored with it
 * (ADR 0008), or, for an event the batch scheduler wrote without one, the one
 * its timestamp encodes.
 *
 * @param event - the event's time and stored clock, both or neither
 * @param startsAt - the match's tip-off
 * @returns the 1-based period and the whole seconds left in it
 */
function eventClock(
  event: Pick<MatchEventResult, "occurredAt" | "period" | "clockSeconds">,
  startsAt: Date,
): MatchClock {
  if (event.period !== null && event.clockSeconds !== null) {
    return { period: event.period, secondsLeft: event.clockSeconds };
  }
  return matchClock(event.occurredAt, startsAt);
}

/**
 * Extended select for match detail — includes events.
 */
const MATCH_DETAIL_SELECT = {
  ...MATCH_LIST_SELECT,
  matchEvents: {
    select: MATCH_EVENT_SELECT,
    orderBy: EVENT_ORDER,
  },
} as const;

/** What a box score shows of each player. */
const BOX_SCORE_PLAYER_SELECT = {
  id: true,
  name: true,
  number: true,
  position: true,
  teamId: true,
  team: {
    select: {
      id: true,
      number: true,
      club: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
} as const;

/** What a shot chart reads of a shot event: its type, for `made`, and location. */
const SHOT_SELECT = {
  eventType: true,
  shotX: true,
  shotY: true,
} as const;

type MatchListResult = Prisma.MatchesGetPayload<{
  select: typeof MATCH_LIST_SELECT;
}>;

type MatchDetailResult = Prisma.MatchesGetPayload<{
  select: typeof MATCH_DETAIL_SELECT;
}>;

type MatchEventResult = Prisma.MatchEventsGetPayload<{
  select: typeof MATCH_EVENT_SELECT;
}>;

type ShotResult = Prisma.MatchEventsGetPayload<{
  select: typeof SHOT_SELECT;
}>;

type BoxScorePlayerResult = Prisma.PlayersGetPayload<{
  select: typeof BOX_SCORE_PLAYER_SELECT;
}>;

/**
 * Where a match's championship is played, named as the championship response
 * names it: the region of a regional championship, the region and department
 * of a departmental one, neither for a national one.
 *
 * @param level - the championship's level
 * @param committee - the home team's committee, which organises a departmental
 *   championship and sits in the league that organises a regional one
 * @returns the championship's `regionName` and `departmentName`
 */
function championshipPlace(
  level: string,
  committee: { departmentName: string; league: { regionName: string } },
): Pick<MatchChampionshipRefDto, "regionName" | "departmentName"> {
  if (level === CompetitionLevel.NATIONAL) {
    return { regionName: null, departmentName: null };
  }
  return {
    regionName: committee.league.regionName,
    departmentName:
      level === CompetitionLevel.DEPARTMENTAL ? committee.departmentName : null,
  };
}

@Injectable()
export class MatchesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves one page of the matches that fit the filters.
   *
   * @param filters - Filters and pagination params
   * @returns Paginated list of matches
   */
  async findMatches(
    filters: GetMatchesQueryDto = {},
  ): Promise<PaginatedResponseDto<MatchResponseDto>> {
    const { page, limit, skip } = resolvePagination(filters);
    const searchClubIds = filters.search
      ? await this.findClubIdsByName(filters.search)
      : undefined;
    const where = this.buildWhereClause(filters, searchClubIds);

    const [matches, total] = await Promise.all([
      this.prisma.client.matches.findMany({
        where,
        select: MATCH_LIST_SELECT,
        orderBy: [{ startsAt: "desc" }, { id: "asc" }],
        skip,
        take: limit,
      }),
      this.prisma.client.matches.count({ where }),
    ]);

    return toPage(
      await this.withLiveScores(matches.map((m) => this.mapMatchToDto(m))),
      total,
      { page, limit },
    );
  }

  /**
   * One competition day's matches, grouped by championship, a page of
   * championships at a time: the matches of today, or of any day.
   *
   * @remarks
   * Championships are ordered most prominent first (`byProminence`), as the
   * home page's round is. Their order needs the category's rank, which the
   * database does not have, so the day's championships are fetched as sort
   * keys and sorted here; only the page's matches are loaded in full. A live
   * match has its score so far.
   *
   * @param filters - the day, the competition filters and the page
   * @returns the page's championships, each with its matches of the day
   */
  async findMatchDay(
    filters: GetMatchDayQueryDto,
  ): Promise<PaginatedResponseDto<ChampionshipMatchesDto>> {
    const { page, limit, skip } = resolvePagination(filters);
    const where = this.buildWhereClause(filters);

    const candidates = await this.prisma.client.championships.findMany({
      where: {
        pools: { some: { teams: { some: { homeMatches: { some: where } } } } },
      },
      select: { id: true, level: true, category: true, division: true },
    });
    const pageIds = candidates
      .sort(byProminence)
      .slice(skip, skip + limit)
      .map(({ id }) => id);

    const matches = await this.prisma.client.matches.findMany({
      where: {
        AND: [
          where,
          { homeTeam: { pool: { championshipId: { in: pageIds } } } },
        ],
      },
      select: MATCH_LIST_SELECT,
      orderBy: [
        { homeTeam: { pool: { letter: "asc" } } },
        { startsAt: "asc" },
        { id: "asc" },
      ],
    });
    const scored = await this.withLiveScores(
      matches.map((m) => this.mapMatchToDto(m)),
    );

    const groups = new Map<number, ChampionshipMatchesDto>();
    for (const match of scored) {
      const { championship } = match.pool;
      const group = groups.get(championship.id);
      if (group) group.matches.push(match);
      else groups.set(championship.id, { championship, matches: [match] });
    }

    // Every id on the page came from a championship with a match that day,
    // under the same filters: that is the filter that selected it.
    return toPage(
      pageIds.map((id) => groups.get(id)!),
      candidates.length,
      { page, limit },
    );
  }

  /**
   * The competition days with a match nearest to a date, before and after
   * it: where a page with no match that day looks back and ahead.
   *
   * @param query - the day to look around, in the competition's time zone
   * @returns the latest day before it and the earliest after it, as
   *   `YYYY-MM-DD` in the competition's time zone; null on a side with none
   */
  async findMatchDays({
    date,
  }: GetMatchDaysQueryDto): Promise<MatchDaysResponseDto> {
    const day = this.competitionDay(date);
    const [before, after] = await Promise.all([
      this.prisma.client.matches.findFirst({
        where: { startsAt: { lt: day.gte } },
        orderBy: { startsAt: "desc" },
        select: { startsAt: true },
      }),
      this.prisma.client.matches.findFirst({
        where: { startsAt: { gte: day.lt } },
        orderBy: { startsAt: "asc" },
        select: { startsAt: true },
      }),
    ]);
    const dayOf = (match: { startsAt: Date } | null) =>
      match
        ? formatInTimeZone(match.startsAt, COMPETITION_TIME_ZONE, "yyyy-MM-dd")
        : null;

    return { previous: dayOf(before), next: dayOf(after) };
  }

  /**
   * The clubs with a team playing now, home or away, for the map to light
   * them up. Read from the live matches, through the partial index on
   * `status`, so it costs one row per live match whatever the season holds.
   *
   * @returns the clubs' IDs, ascending, each once
   */
  async findLiveClubIds(): Promise<number[]> {
    const live = await this.prisma.client.matches.findMany({
      where: { status: MatchStatus.LIVE },
      select: {
        homeTeam: { select: { clubId: true } },
        awayTeam: { select: { clubId: true } },
      },
    });
    const clubIds = new Set(
      live.flatMap(({ homeTeam, awayTeam }) => [
        homeTeam.clubId,
        awayTeam.clubId,
      ]),
    );
    return [...clubIds].sort((a, b) => a - b);
  }

  /**
   * The matches being played in some pools, each with its score so far, as
   * standings count a result: for a table "as it stands".
   *
   * @param poolIds - the pools to read
   * @returns one entry per live match, with its pool; 0–0 before any basket
   */
  async findLiveResults(
    poolIds: readonly number[],
  ): Promise<(StandingMatch & { poolId: number })[]> {
    const live = await this.prisma.client.matches.findMany({
      where: {
        status: MatchStatus.LIVE,
        homeTeam: { poolId: { in: [...poolIds] } },
      },
      select: {
        id: true,
        homeTeamId: true,
        awayTeamId: true,
        homeTeam: { select: { poolId: true } },
      },
    });
    const scores = await this.liveScores(live.map((match) => match.id));

    return live.map((match) => {
      const score = scores.get(match.id);
      return {
        poolId: match.homeTeam.poolId,
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        homeTeamScore: score?.home ?? 0,
        awayTeamScore: score?.away ?? 0,
        forfeit: false,
      };
    });
  }

  async findMatchById(matchId: number): Promise<MatchDetailResponseDto> {
    const match = await this.prisma.client.matches.findUnique({
      where: { id: matchId },
      select: MATCH_DETAIL_SELECT,
    });

    if (!match) {
      throw new NotFoundException(`Match with ID ${matchId} not found`);
    }

    const [detail] = await this.withLiveScores([
      this.mapMatchDetailToDto(match),
    ]);
    // One match in, one match out.
    return detail!;
  }

  async findMatchesByPoolId(poolId: number): Promise<MatchResponseDto[]> {
    const matches = await this.prisma.client.matches.findMany({
      where: { homeTeam: { poolId } },
      select: MATCH_LIST_SELECT,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });

    return this.withLiveScores(matches.map((m) => this.mapMatchToDto(m)));
  }

  async findPlayerMatchStatsByMatchId(
    matchId: number,
  ): Promise<MatchPlayerStatsResponseDto> {
    const match = await this.prisma.client.matches.findUnique({
      where: { id: matchId },
      select: { homeTeamId: true, awayTeamId: true, boxScore: true },
    });

    if (!match) {
      throw new NotFoundException(`Match with ID ${matchId} not found`);
    }

    // Only a completed match has a box score.
    const lines =
      match.boxScore === null ? [] : parseBoxScore(match.boxScore, matchId);
    const players = await this.prisma.client.players.findMany({
      where: { id: { in: lines.map((line) => line.playerId) } },
      select: BOX_SCORE_PLAYER_SELECT,
    });

    const mappedStats = this.mapToPlayerStats(matchId, lines, players);
    const homeRows = mappedStats.filter(
      (s) => s.player.teamId === match.homeTeamId,
    );
    const awayRows = mappedStats.filter(
      (s) => s.player.teamId === match.awayTeamId,
    );

    return {
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      stats: mappedStats,
      homeTeamStats: aggregateTeamMatchStats(homeRows.map((s) => s.stats)),
      awayTeamStats: aggregateTeamMatchStats(awayRows.map((s) => s.stats)),
    };
  }

  /**
   * Every shot a team took, across its season, as its chart reads it.
   *
   * The match filter is a relation, not an `IN` list. Fetching the team's match
   * ids, materialising them in Node and sending them back as
   * `matchId: { in: [...] }` is a round trip and a hand-rolled join for
   * something the database does in one statement.
   *
   * Only the team's own attempts count: one of its players must have taken the
   * shot, which makes them the event's main player (`EVENT_PLAYER_ROLES`). The
   * other player of a shot event (assister, blocker, fouler) did not shoot, so
   * matching either would also pull in the opponent's shots this team's
   * defenders blocked or fouled.
   *
   * The match filter is kept although the player filter already implies it (a
   * player belongs to exactly one team, so every such event is in a match that
   * team played): it is the clause that states the intent, and it costs
   * nothing.
   */
  async findShotsByTeamId(teamId: number): Promise<ShotDto[]> {
    const events = await this.prisma.client.matchEvents.findMany({
      where: {
        match: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
        shotX: { not: null },
        player: { teamId },
      },
      select: SHOT_SELECT,
      orderBy: EVENT_ORDER,
    });

    return events.map((e) => this.mapShotToDto(e));
  }

  /**
   * Every shot a player took, across their season, as their chart reads it.
   *
   * The player must have taken the shot, which makes them the event's main
   * player (`EVENT_PLAYER_ROLES`). A made shot's other player is its
   * `assister`, so matching either would put the shots they assisted on their
   * own chart, as made baskets.
   */
  async findShotsByPlayerId(playerId: number): Promise<ShotDto[]> {
    const events = await this.prisma.client.matchEvents.findMany({
      where: {
        shotX: { not: null },
        playerId,
      },
      select: SHOT_SELECT,
      orderBy: EVENT_ORDER,
    });

    return events.map((e) => this.mapShotToDto(e));
  }

  /**
   * Maps a shot event to its chart entry. Both queries filter on a non-null
   * shotX, and a CHECK constraint keeps shotX and shotY null together, so both
   * are set.
   */
  private mapShotToDto(event: ShotResult): ShotDto {
    return {
      x: event.shotX!.toNumber(),
      y: event.shotY!.toNumber(),
      made: MADE_SHOT_TYPES.has(event.eventType as EventType),
    };
  }

  /**
   * The score so far of each match being played, and of each period it has
   * begun, added up from its events: the stored scores are written at the
   * final whistle, and until then ADR 0008 derives the score on read rather
   * than storing it. One query serves every match asked for; none asked for
   * makes no query.
   *
   * A point goes to its shooter's team, the event's player for a made shot or
   * free throw, as the scheduler's period scores count it. Every list that
   * shows a live match reads its score from here, so they all agree.
   *
   * @param liveIds - the ids of the live matches to score
   * @returns each match's score by id; a match tipped off with no event
   *   written yet stands at 0–0 with no period
   */
  async liveScores(
    liveIds: readonly number[],
  ): Promise<Map<number, LiveScore>> {
    if (liveIds.length === 0) return new Map();

    const twos = [...MADE_SHOT_TYPES].filter(
      (type) => !THREE_POINT_SHOT_TYPES.has(type),
    );
    // Each live match reads its own events, through the match_id index, and
    // each scoring play's shooter by primary key. The aggregate sits inside
    // the lateral subquery so the planner cannot flatten it into one join
    // over the whole events table: joined plainly, its estimates led it to
    // scan the table, 1.3–2 s for staging's 167 live matches against
    // 37–69 ms this way (same rows on one snapshot), 4.2 s against 165 ms
    // for 285 locally.
    const rows = await this.prisma.client.$queryRaw<LivePeriodRow[]>`
      WITH live AS MATERIALIZED (
        SELECT id, home_team_id, away_team_id
        FROM matches
        WHERE id = ANY(${[...liveIds]}::int[])
      )
      SELECT live.id AS "matchId", p.period, p.home, p.away
      FROM live
      CROSS JOIN LATERAL (
        SELECT e.period,
               COALESCE(SUM(points.value) FILTER (WHERE shooter.team_id = live.home_team_id), 0)::int AS home,
               COALESCE(SUM(points.value) FILTER (WHERE shooter.team_id = live.away_team_id), 0)::int AS away
        FROM match_events e
        CROSS JOIN LATERAL (
          SELECT CASE
                   WHEN e.event_type = ANY(${[...THREE_POINT_SHOT_TYPES]}::text[]) THEN 3
                   WHEN e.event_type = ANY(${twos}::text[]) THEN 2
                   WHEN e.event_type = ${EventType.FREE_THROW_MADE} THEN 1
                   ELSE 0
                 END AS value
        ) points
        LEFT JOIN LATERAL (
          SELECT team_id FROM players WHERE id = e.player_id AND points.value > 0
        ) shooter ON true
        WHERE e.match_id = live.id AND e.period IS NOT NULL
        GROUP BY e.period
      ) p
      ORDER BY live.id, p.period
    `;
    const scores = foldLiveScores(rows);
    return new Map(
      liveIds.map((id) => [
        id,
        scores.get(id) ?? { home: 0, away: 0, periods: [] },
      ]),
    );
  }

  /**
   * Gives each live match of a response its score so far and its periods'
   * (`liveScores`).
   *
   * @param matches - the response's matches, in their order
   * @returns the same matches, in the same order, each live one scored
   */
  private async withLiveScores<T extends MatchResponseDto>(
    matches: T[],
  ): Promise<T[]> {
    const scores = await this.liveScores(
      matches
        .filter((match) => match.status === MatchStatus.LIVE)
        .map((match) => match.id),
    );

    return matches.map((match) => {
      const score = scores.get(match.id);
      if (!score) return match;
      return {
        ...match,
        homeTeamScore: score.home,
        awayTeamScore: score.away,
        periodScores: score.periods,
      };
    });
  }

  /**
   * Maps a list query result to MatchResponseDto (no events).
   */
  private mapMatchToDto(match: MatchListResult): MatchResponseDto {
    const pool = match.homeTeam.pool;

    return {
      id: match.id,
      startsAt: match.startsAt,
      matchday: match.matchday,
      status: match.status as MatchStatus,
      homeTeamScore: match.homeTeamScore,
      awayTeamScore: match.awayTeamScore,
      forfeit: match.forfeit,
      overtime: match.overtime,
      // The scheduler writes both sides' periods together, and a CHECK keeps
      // the two arrays the same length.
      periodScores: match.homePeriodScores.map((home, i) => ({
        period: i + 1,
        home,
        away: match.awayPeriodScores[i]!,
      })),
      pool: {
        id: pool.id,
        letter: pool.letter,
        championship: {
          id: pool.championship.id,
          category: pool.championship.category as Category,
          gender: pool.championship.gender as Gender,
          level: pool.championship.level as CompetitionLevel,
          division: pool.championship.division,
          seasonYear: pool.championship.seasonYear,
          ...championshipPlace(
            pool.championship.level,
            match.homeTeam.club.committee,
          ),
        },
      },
      homeTeam: {
        id: match.homeTeam.id,
        number: match.homeTeam.number,
        club: {
          id: match.homeTeam.club.id,
          name: match.homeTeam.club.name,
          committeeId: match.homeTeam.club.committeeId,
          leagueId: match.homeTeam.club.committee.leagueId,
        },
      },
      awayTeam: {
        id: match.awayTeam.id,
        number: match.awayTeam.number,
        club: {
          id: match.awayTeam.club.id,
          name: match.awayTeam.club.name,
          committeeId: match.awayTeam.club.committeeId,
          leagueId: match.awayTeam.club.committee.leagueId,
        },
      },
    };
  }

  /**
   * Maps a detail query result to MatchDetailResponseDto (with events).
   */
  private mapMatchDetailToDto(
    match: MatchDetailResult,
  ): MatchDetailResponseDto {
    return {
      ...this.mapMatchToDto(match),
      matchEvents: match.matchEvents.map((e) =>
        this.mapEventToDto(e, match.startsAt),
      ),
    };
  }

  private mapEventToDto(
    event: MatchEventResult,
    startsAt: Date,
  ): MatchEventDto {
    const clock = eventClock(event, startsAt);
    const eventType = event.eventType as EventType;
    const [mainRole, otherRole] = EVENT_PLAYER_ROLES[eventType];
    const named = [
      { role: mainRole, player: event.player },
      { role: otherRole, player: event.otherPlayer },
    ];

    return {
      id: event.id,
      eventType,
      occurredAt: event.occurredAt,
      period: clock.period,
      secondsLeft: clock.secondsLeft,
      gameSeconds: gameSecondsOf(clock),
      players: named.flatMap(({ role, player }) =>
        role && player
          ? [
              {
                role,
                player: {
                  id: player.id,
                  name: player.name,
                  number: player.number,
                  team: player.team,
                },
              },
            ]
          : [],
      ),
      teamId: event.teamId,
      // A CHECK constraint sets both coordinates or neither.
      shotLocation:
        event.shotX !== null && event.shotY !== null
          ? { x: event.shotX.toNumber(), y: event.shotY.toNumber() }
          : null,
    };
  }

  /**
   * Pairs each box-score line with its player. A line naming a player who no
   * longer exists is an error: the JSON has no foreign key to prevent it.
   */
  private mapToPlayerStats(
    matchId: number,
    lines: BoxScoreLine[],
    players: BoxScorePlayerResult[],
  ): PlayerWithStatsDto[] {
    const playersById = new Map(players.map((p) => [p.id, p]));
    return lines.map(({ playerId, stats }) => {
      const player = playersById.get(playerId);
      if (!player) {
        throw new Error(
          `match ${matchId}: box score names unknown player ${playerId}`,
        );
      }
      return {
        player: {
          ...mapPlayerSummary(player),
          team: player.team,
        },
        stats: {
          ...stats,
          playtimeSeconds: stats.playtimeIntervals.reduce(
            (total, [start, end]) => total + (end - start),
            0,
          ),
        },
      };
    });
  }

  /**
   * The ids of the clubs whose name contains `search`, at most one per club in
   * the database (4,368 in production), so the list is a bounded set of bind
   * parameters however short the search.
   *
   * The match search filters on these ids rather than on `club.name` through
   * the relation. On a production-sized database, the relation form joins both
   * teams and both clubs and sorts every match before the `OR` on two names can
   * discard any: 600 ms for a 20-row page and 219 ms for its count, against
   * 1.4 ms and 111 ms filtering on club ids.
   */
  private async findClubIdsByName(search: string): Promise<number[]> {
    const clubs = await this.prisma.client.clubs.findMany({
      where: { name: nameContains(search) },
      select: { id: true },
    });

    return clubs.map((club) => club.id);
  }

  /**
   * Builds the Prisma where clause from filters.
   *
   * @param filters - Match filters
   * @param searchClubIds - Ids of the clubs matching `filters.search`, when set
   * @returns Prisma where clause
   */
  private buildWhereClause(
    filters: GetMatchesQueryDto,
    searchClubIds?: number[],
  ): Prisma.MatchesWhereInput {
    const homeTeam = buildPoolScopeWhere(filters);
    const club = buildClubOrganizationWhere(filters);

    return {
      // A match's pool is its home team's, so every pool or championship
      // filter goes through the home team.
      ...(homeTeam ? { homeTeam } : {}),
      // Both are OR-groups over home/away team — andWhere AND-composes them
      // instead of letting one overwrite the other on a shared OR key.
      ...andWhere<Prisma.MatchesWhereInput>(
        club
          ? { OR: [{ homeTeam: { club } }, { awayTeam: { club } }] }
          : undefined,
        searchClubIds
          ? {
              OR: [
                { homeTeam: { clubId: { in: searchClubIds } } },
                { awayTeam: { clubId: { in: searchClubIds } } },
              ],
            }
          : undefined,
      ),
      ...(filters.matchday ? { matchday: filters.matchday } : {}),
      ...(filters.date ? { startsAt: this.competitionDay(filters.date) } : {}),
    };
  }

  /**
   * The instants of one competition day, as a `startsAt` range.
   *
   * Half-open [start of day, start of next day), both bounds built from the
   * *string* overload of `fromZonedTime`, which never consults the process's
   * ambient time zone. `new Date("2024-02-05T00:00:00")` would: with no zone
   * designator it parses as ambient local time, and across all 418 IANA zones
   * x 366 days of 2024 it slides an hour on 7 (zone, day) pairs — the days
   * those zones spring forward at midnight, where 00:00 does not exist
   * locally. `TZ=UTC` is pinned in every image and in Jest, but the bound must
   * not depend on configuration.
   *
   * The upper bound is next-day midnight under `lt`: a bound at
   * `23:59:59.999` would leave a match tipping off at exactly that instant
   * outside its own date. It is a wall-clock instant rather than `start + 24h`
   * because a Paris day is 23 hours on the last Sunday in March and 25 on the
   * last in October.
   *
   * @param date - the day, as `YYYY-MM-DD` in the competition's time zone
   */
  private competitionDay(date: string): { gte: Date; lt: Date } {
    const nextDay = new Date(`${date}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);

    return {
      gte: fromZonedTime(`${date}T00:00:00`, COMPETITION_TIME_ZONE),
      lt: fromZonedTime(
        `${nextDay.toISOString().slice(0, 10)}T00:00:00`,
        COMPETITION_TIME_ZONE,
      ),
    };
  }
}
