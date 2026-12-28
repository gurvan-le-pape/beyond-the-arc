SET lock_timeout = '5s';

BEGIN;

-- The points of a list of periods.
CREATE FUNCTION total(periods smallint[]) RETURNS integer
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN (SELECT coalesce(sum(points), 0)::integer FROM unnest(periods) AS points);

-- A fixture, and its result once it is over.
CREATE TABLE matches (
  id integer PRIMARY KEY,
  pool_id integer NOT NULL,
  round smallint NOT NULL,
  starts_at timestamptz NOT NULL,
  home_team_id integer NOT NULL,
  away_team_id integer NOT NULL,
  -- `no_result`: the engine gave up on it, and it is played again by hand. It shows no score.
  status varchar(9) NOT NULL,
  home_score smallint,
  away_score smallint,
  -- The points of each period, the overtimes after the fourth. Empty until it is finished.
  home_periods smallint[] NOT NULL,
  away_periods smallint[] NOT NULL,
  CONSTRAINT matches_round_from_1 CHECK (round >= 1),
  CONSTRAINT matches_starts_at_a_time CHECK (isfinite(starts_at)),
  CONSTRAINT matches_home_team_of_pool FOREIGN KEY (pool_id, home_team_id)
    REFERENCES teams (pool_id, id),
  CONSTRAINT matches_away_team_of_pool FOREIGN KEY (pool_id, away_team_id)
    REFERENCES teams (pool_id, id),
  CONSTRAINT matches_two_teams CHECK (home_team_id <> away_team_id),
  CONSTRAINT matches_one_per_direction UNIQUE (home_team_id, away_team_id),
  CONSTRAINT matches_status_known
    CHECK (status IN ('scheduled', 'live', 'finished', 'forfeit', 'no_result')),
  -- array_position() fails on a list of lists, so that is asked first.
  CONSTRAINT matches_home_periods_whole CHECK (CASE WHEN array_ndims(home_periods) > 1 THEN false
    ELSE array_position(home_periods, NULL) IS NULL AND 0 <= ALL (home_periods) END),
  CONSTRAINT matches_away_periods_whole CHECK (CASE WHEN array_ndims(away_periods) > 1 THEN false
    ELSE array_position(away_periods, NULL) IS NULL AND 0 <= ALL (away_periods) END),
  -- The rules below are met by an empty score: this one says when there is none.
  CONSTRAINT matches_score_only_once_over CHECK (num_nonnulls(home_score, away_score)
    = CASE WHEN status IN ('finished', 'forfeit') THEN 2 ELSE 0 END),
  CONSTRAINT matches_periods_only_once_finished
    CHECK (status = 'finished' OR cardinality(home_periods) + cardinality(away_periods) = 0),
  CONSTRAINT matches_finished_after_4_periods CHECK (status <> 'finished'
    OR cardinality(home_periods) >= 4 AND cardinality(home_periods) = cardinality(away_periods)),
  CONSTRAINT matches_finished_score_of_its_periods CHECK (status <> 'finished'
    OR home_score = total(home_periods) AND away_score = total(away_periods)),
  CONSTRAINT matches_finished_without_a_tie
    CHECK (status <> 'finished' OR home_score <> away_score),
  CONSTRAINT matches_forfeit_20_to_0
    CHECK (status <> 'forfeit' OR (home_score, away_score) IN ((20, 0), (0, 20)))
);

COMMIT;
