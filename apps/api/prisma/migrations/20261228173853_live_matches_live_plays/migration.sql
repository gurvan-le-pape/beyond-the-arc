SET lock_timeout = '5s';

BEGIN;

-- A list as every reader expects one: a single row of values, none of them NULL.
-- array_position() fails on a list of lists, so that is asked first.
CREATE FUNCTION is_whole(list anyarray) RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT CASE WHEN array_ndims(list) > 1 THEN false
    ELSE array_position(list, NULL) IS NULL END $$;

CREATE FUNCTION is_without_repeat(ids integer[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  RETURN (SELECT count(*) = count(DISTINCT id) FROM unnest(ids) AS id);

-- Where a match being played stands: what the API shows of it, and what the engine needs to
-- carry on after a stop. It goes at the final whistle. A match without a result keeps it, as
-- the point from which it is played again; nothing of that one is shown.
CREATE TABLE live_matches (
  match_id integer PRIMARY KEY REFERENCES matches (id),
  -- What is left of the period.
  clock_seconds smallint NOT NULL,
  -- The points of each period so far, the one being played included.
  home_periods smallint[] NOT NULL,
  away_periods smallint[] NOT NULL,
  period smallint NOT NULL GENERATED ALWAYS AS (cardinality(home_periods)) STORED,
  home_score smallint NOT NULL GENERATED ALWAYS AS (total(home_periods)) STORED,
  away_score smallint NOT NULL GENERATED ALWAYS AS (total(away_periods)) STORED,
  -- The players of both teams on court now.
  on_court integer[] NOT NULL,
  -- Everyone who has played, then 15 figures for each, player after player in this order.
  -- docs/live-statistics.json names the 15, in theirs.
  player_ids integer[] NOT NULL,
  statistics smallint[] NOT NULL,
  -- For the engine alone: the API's role cannot read these two.
  engine_notes_version smallint NOT NULL,
  engine_notes json NOT NULL,
  CONSTRAINT live_matches_clock_from_0 CHECK (clock_seconds >= 0),
  CONSTRAINT live_matches_home_periods_whole
    CHECK (is_whole(home_periods) AND 0 <= ALL (home_periods)),
  CONSTRAINT live_matches_away_periods_whole
    CHECK (is_whole(away_periods) AND 0 <= ALL (away_periods)),
  CONSTRAINT live_matches_in_a_period CHECK (cardinality(home_periods) >= 1),
  CONSTRAINT live_matches_same_periods
    CHECK (cardinality(home_periods) = cardinality(away_periods)),
  CONSTRAINT live_matches_on_court_whole CHECK (is_whole(on_court)),
  CONSTRAINT live_matches_on_court_without_repeat CHECK (is_without_repeat(on_court)),
  -- Two a side at least, whatever the fouls, and five at most.
  CONSTRAINT live_matches_4_to_10_on_court CHECK (cardinality(on_court) BETWEEN 4 AND 10),
  CONSTRAINT live_matches_players_whole CHECK (is_whole(player_ids)),
  CONSTRAINT live_matches_players_without_repeat CHECK (is_without_repeat(player_ids)),
  CONSTRAINT live_matches_players_on_court CHECK (on_court <@ player_ids),
  CONSTRAINT live_matches_statistics_whole CHECK (is_whole(statistics)),
  CONSTRAINT live_matches_15_figures_a_player
    CHECK (cardinality(statistics) = 15 * cardinality(player_ids)),
  CONSTRAINT live_matches_notes_version_from_1 CHECK (engine_notes_version >= 1),
  CONSTRAINT live_matches_notes_an_object CHECK (json_typeof(engine_notes) = 'object')
)
-- Written again every few seconds: the new version of a row fits beside the old one.
WITH (fillfactor = 50);

-- The plays of a match being played, one row each.
CREATE TABLE live_plays (
  match_id integer NOT NULL REFERENCES live_matches (match_id) ON DELETE CASCADE,
  number smallint NOT NULL,
  kind varchar(30) NOT NULL,
  -- None for what is nobody's, such as the end of a period.
  side varchar(4),
  player_id integer REFERENCES players (id),
  other_player_id integer REFERENCES players (id),
  -- Where a shot was taken, seen from above with the basket attacked at the bottom: x from the
  -- left sideline, y from the baseline.
  x_cm smallint,
  y_cm smallint,
  period smallint NOT NULL,
  clock_seconds smallint NOT NULL,
  -- The score after the play.
  home_score smallint NOT NULL,
  away_score smallint NOT NULL,
  occurred_at timestamptz NOT NULL,
  -- The database's own time: the engine has no right to give another.
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (match_id, number),
  CONSTRAINT live_plays_number_from_1 CHECK (number >= 1),
  CONSTRAINT live_plays_kind_not_blank CHECK (kind ~ '[[:alnum:]]'),
  CONSTRAINT live_plays_side_known CHECK (side IN ('home', 'away')),
  CONSTRAINT live_plays_player_of_a_side CHECK (player_id IS NULL OR side IS NOT NULL),
  CONSTRAINT live_plays_other_player_second
    CHECK (other_player_id IS NULL OR player_id IS NOT NULL),
  CONSTRAINT live_plays_two_players CHECK (other_player_id <> player_id),
  CONSTRAINT live_plays_place_whole CHECK (num_nulls(x_cm, y_cm) <> 1),
  CONSTRAINT live_plays_place_on_court
    CHECK (x_cm BETWEEN 0 AND 1500 AND y_cm BETWEEN 0 AND 2800),
  CONSTRAINT live_plays_period_from_1 CHECK (period >= 1),
  CONSTRAINT live_plays_clock_from_0 CHECK (clock_seconds >= 0),
  CONSTRAINT live_plays_score_from_0 CHECK (home_score >= 0 AND away_score >= 0),
  CONSTRAINT live_plays_at_a_time CHECK (isfinite(occurred_at) AND isfinite(written_at)),
  CONSTRAINT live_plays_never_written_ahead CHECK (occurred_at <= written_at)
);

COMMIT;
