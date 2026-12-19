// apps/backend/common/utils/standings.util.ts

/** Competition points for a win, a loss and a forfeit. */
const POINTS = { WIN: 2, LOSS: 1, FORFEIT: 0 } as const;

/**
 * The fields of a match that decide the standings. Select these on completed
 * matches only: a match in any other status has no result to count.
 */
export const STANDING_MATCH_SELECT = {
  homeTeamId: true,
  awayTeamId: true,
  homeTeamScore: true,
  awayTeamScore: true,
  forfeit: true,
} as const;

/** A match as {@link computeStandings} reads it. */
export interface StandingMatch {
  homeTeamId: number;
  awayTeamId: number;
  homeTeamScore: number | null;
  awayTeamScore: number | null;
  forfeit: boolean;
}

/** One team's season record in its pool. */
export interface Standing {
  teamId: number;
  points: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  gamesForfeited: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifference: number;
}

function emptyStanding(teamId: number): Standing {
  return {
    teamId,
    points: 0,
    gamesPlayed: 0,
    gamesWon: 0,
    gamesLost: 0,
    gamesForfeited: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDifference: 0,
  };
}

/**
 * Adds one team's side of a result. A win is 2 points and a loss 1. In a
 * forfeited match the team that lost is the one that forfeited, for 0 points.
 */
function addResult(
  standing: Standing,
  scored: number,
  conceded: number,
  forfeit: boolean,
): void {
  standing.gamesPlayed += 1;
  standing.pointsFor += scored;
  standing.pointsAgainst += conceded;
  standing.pointDifference += scored - conceded;

  if (scored > conceded) {
    standing.gamesWon += 1;
    standing.points += POINTS.WIN;
  } else if (forfeit) {
    standing.gamesForfeited += 1;
    standing.points += POINTS.FORFEIT;
  } else {
    standing.gamesLost += 1;
    standing.points += POINTS.LOSS;
  }
}

/**
 * A pool's standings, best first: by points, then point difference, then team
 * id so that the order of tied teams is stable. Tied teams share a rank.
 *
 * Every team gets a row, played or not. A match is ignored when it has no
 * score, and a side is ignored when its team is not in `teamIds`.
 *
 * @param teamIds - the pool's teams
 * @param matches - the pool's completed matches
 * @returns one ranked row per team
 */
export function computeStandings(
  teamIds: readonly number[],
  matches: readonly StandingMatch[],
): (Standing & { rank: number })[] {
  const byTeam = new Map(teamIds.map((id) => [id, emptyStanding(id)]));

  for (const match of matches) {
    const { homeTeamScore: home, awayTeamScore: away, forfeit } = match;
    if (home === null || away === null) continue;

    const homeStanding = byTeam.get(match.homeTeamId);
    if (homeStanding) addResult(homeStanding, home, away, forfeit);
    const awayStanding = byTeam.get(match.awayTeamId);
    if (awayStanding) addResult(awayStanding, away, home, forfeit);
  }

  const ordered = [...byTeam.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.pointDifference - a.pointDifference ||
      a.teamId - b.teamId,
  );
  // Tied on points and point difference, a team shares the rank above it;
  // otherwise its rank is its position, so the next team after a tie skips.
  let previous: (Standing & { rank: number }) | undefined;
  return ordered.map((standing, index) => {
    const rank =
      previous?.points === standing.points &&
      previous.pointDifference === standing.pointDifference
        ? previous.rank
        : index + 1;
    previous = { ...standing, rank };
    return previous;
  });
}

/** A team's row in its pool's table as it stands, live matches counted. */
export type LiveStanding = Standing & {
  rank: number;
  /** The team's rank in the official table, completed matches only. */
  officialRank: number;
  /** Whether the team is in a match being played. */
  isPlaying: boolean;
};

/**
 * A pool's table as it stands: its completed matches, and each match being
 * played as if it ended at its current score. Basketball has no draws, so a
 * live match that is tied counts for neither team until one of them leads.
 *
 * @param teamIds - the pool's teams; each gets a row
 * @param completed - the pool's completed matches
 * @param live - the pool's matches being played, with their scores so far
 * @returns one row per team, ranked as `computeStandings` ranks, each with its
 *   official rank and whether it is playing now
 */
export function computeLiveStandings(
  teamIds: readonly number[],
  completed: readonly StandingMatch[],
  live: readonly StandingMatch[],
): LiveStanding[] {
  const officialRank = new Map(
    computeStandings(teamIds, completed).map((row) => [row.teamId, row.rank]),
  );
  const playing = new Set(
    live.flatMap((match) => [match.homeTeamId, match.awayTeamId]),
  );
  const decided = live.filter(
    (match) => match.homeTeamScore !== match.awayTeamScore,
  );

  return computeStandings(teamIds, [...completed, ...decided]).map((row) => ({
    ...row,
    // Every row's team is one of teamIds, which the official table ranks.
    officialRank: officialRank.get(row.teamId)!,
    isPlaying: playing.has(row.teamId),
  }));
}
