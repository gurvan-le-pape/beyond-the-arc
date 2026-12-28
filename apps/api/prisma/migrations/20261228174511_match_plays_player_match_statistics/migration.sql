SET lock_timeout = '5s';

BEGIN;

-- 0 stands for nobody below, so no player may have it.
-- squawk-ignore constraint-missing-not-valid -- Runs before the first season, on an empty table.
ALTER TABLE players ADD CONSTRAINT players_id_from_1 CHECK (id >= 1);

-- A CHECK cannot go through a list by itself: these two do it for the rules below.
CREATE FUNCTION is_without_blank(texts text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  RETURN NOT EXISTS (SELECT FROM unnest(texts) AS text WHERE text !~ '[[:alnum:]]');
CREATE FUNCTION are_two_players(player_ids integer[], other_player_ids integer[])
  RETURNS boolean
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  RETURN NOT EXISTS (SELECT FROM unnest(player_ids, other_player_ids) AS play (player, other)
    WHERE player = other AND player <> 0);

-- Every play of a finished match, in one row: one list for each field, and one place in all
-- the lists for each play, in the order they happened. No list can hold a NULL, so what a play
-- does not have is written 0, or -1 for its place (docs/match-plays.md).
CREATE TABLE match_plays (
  match_id integer PRIMARY KEY REFERENCES matches (id),
  kinds varchar(30)[] COMPRESSION lz4 NOT NULL,
  -- 1 home, 2 away, 0 nobody's.
  sides smallint[] NOT NULL,
  player_ids integer[] NOT NULL,
  other_player_ids integer[] NOT NULL,
  xs_cm smallint[] NOT NULL,
  ys_cm smallint[] NOT NULL,
  periods smallint[] NOT NULL,
  clocks_seconds smallint[] NOT NULL,
  -- The score after each play.
  home_scores smallint[] NOT NULL,
  away_scores smallint[] NOT NULL,
  -- PostgreSQL checks the rules in the order of their names, and those that compare two lists
  -- fail on a list of lists: this one comes before them.
  CONSTRAINT match_plays_each_list_whole CHECK (is_whole(kinds) AND is_whole(sides)
    AND is_whole(player_ids) AND is_whole(other_player_ids) AND is_whole(xs_cm)
    AND is_whole(ys_cm) AND is_whole(periods) AND is_whole(clocks_seconds)
    AND is_whole(home_scores) AND is_whole(away_scores)),
  CONSTRAINT match_plays_at_least_one CHECK (cardinality(kinds) >= 1),
  CONSTRAINT match_plays_lists_of_one_length CHECK (cardinality(kinds) = ALL (ARRAY[
    cardinality(sides), cardinality(player_ids), cardinality(other_player_ids),
    cardinality(xs_cm), cardinality(ys_cm), cardinality(periods), cardinality(clocks_seconds),
    cardinality(home_scores), cardinality(away_scores)])),
  CONSTRAINT match_plays_kinds_not_blank CHECK (is_without_blank(kinds)),
  CONSTRAINT match_plays_sides_known CHECK (sides <@ '{0,1,2}'),
  CONSTRAINT match_plays_players_from_0
    CHECK (0 <= ALL (player_ids) AND 0 <= ALL (other_player_ids)),
  CONSTRAINT match_plays_player_of_a_side
    CHECK (array_positions(sides, 0::smallint) <@ array_positions(player_ids, 0)),
  CONSTRAINT match_plays_other_player_second
    CHECK (array_positions(player_ids, 0) <@ array_positions(other_player_ids, 0)),
  CONSTRAINT match_plays_two_players CHECK (are_two_players(player_ids, other_player_ids)),
  CONSTRAINT match_plays_places_on_court CHECK (-1 <= ALL (xs_cm) AND 1500 >= ALL (xs_cm)
    AND -1 <= ALL (ys_cm) AND 2800 >= ALL (ys_cm)),
  CONSTRAINT match_plays_places_whole
    CHECK (array_positions(xs_cm, (-1)::smallint) = array_positions(ys_cm, (-1)::smallint)),
  CONSTRAINT match_plays_periods_from_1 CHECK (1 <= ALL (periods)),
  CONSTRAINT match_plays_clocks_from_0 CHECK (0 <= ALL (clocks_seconds)),
  CONSTRAINT match_plays_scores_from_0
    CHECK (0 <= ALL (home_scores) AND 0 <= ALL (away_scores))
);

-- What each player who entered a finished match did in it.
CREATE TABLE player_match_statistics (
  match_id integer NOT NULL REFERENCES matches (id),
  player_id integer NOT NULL REFERENCES players (id),
  -- On court.
  seconds smallint NOT NULL,
  points smallint NOT NULL
    GENERATED ALWAYS AS (2 * twos_made + 3 * threes_made + free_throws_made) STORED,
  twos_made smallint NOT NULL,
  twos_taken smallint NOT NULL,
  threes_made smallint NOT NULL,
  threes_taken smallint NOT NULL,
  free_throws_made smallint NOT NULL,
  free_throws_taken smallint NOT NULL,
  rebounds_offensive smallint NOT NULL,
  rebounds_defensive smallint NOT NULL,
  assists smallint NOT NULL,
  steals smallint NOT NULL,
  blocks smallint NOT NULL,
  turnovers smallint NOT NULL,
  fouls smallint NOT NULL,
  -- The only one that can be below zero.
  plus_minus smallint NOT NULL,
  PRIMARY KEY (match_id, player_id),
  CONSTRAINT player_match_statistics_figures_from_0 CHECK (0 <= ALL (ARRAY[seconds, twos_made,
    twos_taken, threes_made, threes_taken, free_throws_made, free_throws_taken,
    rebounds_offensive, rebounds_defensive, assists, steals, blocks, turnovers, fouls])),
  CONSTRAINT player_match_statistics_twos_taken CHECK (twos_made <= twos_taken),
  CONSTRAINT player_match_statistics_threes_taken CHECK (threes_made <= threes_taken),
  CONSTRAINT player_match_statistics_free_throws_taken
    CHECK (free_throws_made <= free_throws_taken)
);

COMMIT;
