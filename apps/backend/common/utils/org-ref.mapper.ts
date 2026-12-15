// apps/backend/common/utils/org-ref.mapper.ts
import type { CompetitionLevel } from "@common/constants";

/** The club fields behind ClubRefDto: the club, its committee and league. */
export const CLUB_REF_SELECT = {
  id: true,
  name: true,
  committee: {
    select: {
      id: true,
      name: true,
      league: { select: { id: true, name: true } },
    },
  },
} as const;

/**
 * The pool fields behind PoolRefDto, with the championship fields a team or
 * player response reads beside it (season, category, gender).
 */
export const POOL_REF_SELECT = {
  id: true,
  letter: true,
  championship: {
    select: {
      id: true,
      seasonYear: true,
      category: true,
      gender: true,
      level: true,
      division: true,
    },
  },
} as const;

interface NamedRef {
  id: number;
  name: string;
}

/** A club as CLUB_REF_SELECT returns it. */
export interface ClubRefFields extends NamedRef {
  committee: NamedRef & { league: NamedRef };
}

/** A pool as POOL_REF_SELECT returns it. */
export interface PoolRefFields {
  id: number;
  letter: string;
  championship: { id: number; level: string; division: number };
}

/** Maps a CLUB_REF_SELECT club to the ClubRefDto shape. */
export function mapClubRef(club: ClubRefFields): {
  id: number;
  name: string;
  committee: NamedRef & { league: NamedRef };
} {
  return {
    id: club.id,
    name: club.name,
    committee: {
      id: club.committee.id,
      name: club.committee.name,
      league: {
        id: club.committee.league.id,
        name: club.committee.league.name,
      },
    },
  };
}

/** Maps a POOL_REF_SELECT pool to the PoolRefDto shape. */
export function mapPoolRef(pool: PoolRefFields): {
  id: number;
  letter: string;
  championship: { id: number; level: CompetitionLevel; division: number };
} {
  return {
    id: pool.id,
    letter: pool.letter,
    championship: {
      id: pool.championship.id,
      level: pool.championship.level as CompetitionLevel,
      division: pool.championship.division,
    },
  };
}
