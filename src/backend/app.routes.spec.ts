// src/backend/app.routes.spec.ts
import type { Server } from "node:http";

import { configureApp } from "@common/utils";
import { CACHE_MANAGER } from "@nestjs/cache-manager";
import type { INestApplication, Type } from "@nestjs/common";
import { NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Cache } from "cache-manager";
import { PARAMS_PROVIDER_TOKEN } from "nestjs-pino";
import { PrismaService } from "prisma/prisma.service";
import request from "supertest";

import { AppModule } from "./app.module";
import { ChampionshipsService } from "./modules/competitions/championships/championships.service";
import { LeaderboardsService } from "./modules/competitions/leaderboards/leaderboards.service";
import { PoolsService } from "./modules/competitions/pools/pools.service";
import { MatchesService } from "./modules/matches/matches.service";
import { ClubsService } from "./modules/organizations/clubs/clubs.service";
import { CommitteesService } from "./modules/organizations/committees/committees.service";
import { LeaguesService } from "./modules/organizations/leagues/leagues.service";
import { PlayersService } from "./modules/players/players.service";
import { StatsService } from "./modules/stats/stats.service";
import { TeamsService } from "./modules/teams/teams.service";

/**
 * Every API route, sent over HTTP through the real application with the
 * services mocked: the URL reaches the right service method, with its path
 * parameter parsed to a number and its query validated into the DTO, and the
 * return value comes back in the envelope. The services' own specs and the
 * integration tests cover what the methods do; `app.pipeline.spec.ts` covers
 * the cache, the envelope and the error filter.
 */

/** A service method stub that resolves to `value`. */
type Stub = jest.Mock<Promise<unknown>, unknown[]>;

interface RouteCase {
  readonly url: string;
  readonly service: Type;
  readonly method: string;
  readonly args: readonly unknown[];
}

const ROUTES: readonly RouteCase[] = [
  {
    url: "/api/championships/7",
    service: ChampionshipsService,
    method: "findChampionshipById",
    args: [7],
  },
  {
    url: "/api/championships?leagueId=4",
    service: ChampionshipsService,
    method: "findChampionships",
    args: [expect.objectContaining({ leagueId: 4 })],
  },
  {
    url: "/api/pools/7/leaderboard",
    service: LeaderboardsService,
    method: "findLeaderboardsByPoolId",
    args: [7],
  },
  {
    url: "/api/pools/recent",
    service: PoolsService,
    method: "findRecentPools",
    args: [],
  },
  {
    url: "/api/pools/7/matches",
    service: MatchesService,
    method: "findMatchesByPoolId",
    args: [7],
  },
  {
    url: "/api/matches?poolId=4&matchday=2",
    service: MatchesService,
    method: "findAllMatches",
    args: [expect.objectContaining({ poolId: 4, matchday: 2 })],
  },
  {
    url: "/api/matches/7",
    service: MatchesService,
    method: "findMatchById",
    args: [7],
  },
  {
    url: "/api/matches/7/player-stats",
    service: MatchesService,
    method: "findPlayerMatchStatsByMatchId",
    args: [7],
  },
  {
    url: "/api/matches/7/events",
    service: MatchesService,
    method: "findMatchEventsByMatchId",
    args: [7],
  },
  {
    url: "/api/players/7/shots",
    service: MatchesService,
    method: "findShotsByPlayerId",
    args: [7],
  },
  {
    url: "/api/teams/7/shots",
    service: MatchesService,
    method: "findShotsByTeamId",
    args: [7],
  },
  {
    url: "/api/clubs/all",
    service: ClubsService,
    method: "findAllClubs",
    args: [],
  },
  {
    url: "/api/clubs?committeeId=4",
    service: ClubsService,
    method: "findClubsByFilters",
    args: [expect.objectContaining({ committeeId: 4 })],
  },
  {
    url: "/api/clubs/7",
    service: ClubsService,
    method: "findClubById",
    args: [7],
  },
  {
    url: "/api/committees",
    service: CommitteesService,
    method: "findAllCommittees",
    args: [],
  },
  {
    url: "/api/committees?leagueId=4",
    service: CommitteesService,
    method: "findCommitteesByLeague",
    args: [4],
  },
  {
    url: "/api/committees/7",
    service: CommitteesService,
    method: "findCommitteeById",
    args: [7],
  },
  {
    url: "/api/leagues",
    service: LeaguesService,
    method: "findAllLeagues",
    args: [],
  },
  {
    url: "/api/leagues/7",
    service: LeaguesService,
    method: "findLeagueById",
    args: [7],
  },
  {
    url: "/api/players?clubId=4",
    service: PlayersService,
    method: "findAllPlayers",
    args: [expect.objectContaining({ clubId: 4 })],
  },
  {
    url: "/api/players/7",
    service: PlayersService,
    method: "findPlayerById",
    args: [7],
  },
  {
    url: "/api/players/7/matches",
    service: PlayersService,
    method: "findPlayerMatchHistory",
    args: [7],
  },
  { url: "/api/stats", service: StatsService, method: "getStats", args: [] },
  {
    url: "/api/teams?clubId=4",
    service: TeamsService,
    method: "findAllTeams",
    args: [expect.objectContaining({ clubId: 4 })],
  },
  {
    url: "/api/teams/7",
    service: TeamsService,
    method: "findTeamById",
    args: [7],
  },
  {
    url: "/api/teams/7/matches",
    service: TeamsService,
    method: "findTeamMatchHistory",
    args: [7],
  },
];

const SERVICES = [...new Set(ROUTES.map((route) => route.service))];

/** One mock object per service, holding a stub for each method a route calls. */
const mocks = new Map<Type, Record<string, Stub>>(
  SERVICES.map((service) => [
    service,
    Object.fromEntries(
      ROUTES.filter((route) => route.service === service).map((route) => [
        route.method,
        jest.fn(),
      ]),
    ),
  ]),
);

function stub(route: RouteCase): Stub {
  // Every route's method was put in its service's mock just above.
  return mocks.get(route.service)![route.method];
}

describe("API routes (composed, services mocked)", () => {
  let app: INestApplication;
  let server: Server;
  let cache: Cache;

  beforeAll(async () => {
    let builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ client: {} })
      .overrideProvider(PARAMS_PROVIDER_TOKEN)
      .useValue({ pinoHttp: { level: "silent" } });
    for (const [service, mock] of mocks) {
      builder = builder.overrideProvider(service).useValue(mock);
    }
    const moduleRef = await builder.compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();

    server = app.getHttpServer() as Server;
    cache = app.get<Cache>(CACHE_MANAGER);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await cache.clear();
  });

  it.each(ROUTES)("GET $url calls $method", async (route) => {
    const payload = { marker: route.method };
    stub(route).mockResolvedValue(payload);

    const res = await request(server).get(route.url).expect(200);

    expect(stub(route)).toHaveBeenCalledTimes(1);
    expect(stub(route)).toHaveBeenCalledWith(...route.args);
    expect(res.body.data).toEqual(payload);
  });

  it.each(ROUTES.filter((route) => /\/7(\/|$)/.test(route.url)))(
    "GET $url rejects an id past the int4 ceiling without calling $method",
    async (route) => {
      await request(server)
        .get(route.url.replace("/7", "/2147483648"))
        .expect(400);

      expect(stub(route)).not.toHaveBeenCalled();
    },
  );

  it("passes a service's NotFoundException through as a 404", async () => {
    const route = ROUTES.find((r) => r.method === "findPlayerById")!;
    stub(route).mockRejectedValue(new NotFoundException("Player 7 not found"));

    const res = await request(server).get("/api/players/7").expect(404);

    expect(res.body).toMatchObject({
      statusCode: 404,
      message: "Player 7 not found",
    });
  });
});
