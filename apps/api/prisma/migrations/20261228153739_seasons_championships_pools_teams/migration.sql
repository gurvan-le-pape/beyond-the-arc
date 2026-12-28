SET lock_timeout = '5s';

BEGIN;

-- Whether the ties of a season's row are whole: a list, empty if there was none, of
--   {"pool": 412, "teams": [9880, 9874, 9871, 9875],
--    "separated_by": ["draw", "draw", "points_scored"], "draws": [[9871, 9874, 9880]]}
-- `pool` and `teams` are numbers of the season before, the teams in decided order, the best
-- first. `separated_by` says what put each team before the next one, so it has one entry
-- less than `teams`. `draws` has one list for each draw, the teams that took part by
-- number, and is empty without one. With `rules_version`, that is what a draw is made from.
CREATE FUNCTION tie_decisions_whole(ties jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN CASE
    -- What each part is, first: the reads below would fail on anything else.
    WHEN jsonb_typeof(ties) <> 'array' THEN false
    WHEN EXISTS (
      SELECT FROM jsonb_array_elements(ties) AS tie
      WHERE NOT CASE WHEN jsonb_typeof(tie) = 'object' THEN
        tie ?& ARRAY['pool', 'teams', 'separated_by', 'draws']
        AND tie - ARRAY['pool', 'teams', 'separated_by', 'draws'] = '{}'
        AND tie ->> 'pool' ~ '^[1-9][0-9]*$' AND jsonb_typeof(tie -> 'pool') = 'number'
        -- The largest `integer`, as every number of a pool or a team.
        AND tie -> 'pool' <= '2147483647'
        AND jsonb_typeof(tie -> 'teams') = 'array'
        AND jsonb_typeof(tie -> 'separated_by') = 'array'
      ELSE false END
    ) THEN false
    ELSE NOT EXISTS (
      SELECT FROM jsonb_array_elements(ties) AS tie
      WHERE jsonb_array_length(tie -> 'teams') < 2
        OR jsonb_array_length(tie -> 'separated_by') <> jsonb_array_length(tie -> 'teams') - 1
        OR EXISTS (
          SELECT FROM jsonb_array_elements(tie -> 'teams') AS team
          WHERE jsonb_typeof(team) <> 'number' OR team #>> '{}' !~ '^[1-9][0-9]*$'
            OR team > '2147483647')
        OR EXISTS (
          SELECT FROM jsonb_array_elements(tie -> 'separated_by') AS criterion
          WHERE criterion NOT IN
            ('"wins_between"', '"difference_between"', '"points_scored"', '"draw"'))
        -- The teams of a draw are neighbours in the decided order, with nothing but the
        -- draw between them. Compared as text: 9874.0 would equal 9874, and is written
        -- differently in what a draw is made from.
        OR (tie -> 'draws')::text <> (
          SELECT coalesce(jsonb_agg(entrants ORDER BY place), '[]')::text
          FROM (
            SELECT min(place) AS place, jsonb_agg(team ORDER BY team) AS entrants
            FROM (
              SELECT team, place,
                count(*) FILTER (WHERE criterion <> '"draw"') OVER (ORDER BY place) AS level
              FROM jsonb_array_elements(tie -> 'teams') WITH ORDINALITY AS teams (team, place)
              LEFT JOIN jsonb_array_elements(tie -> 'separated_by')
                WITH ORDINALITY AS separations (criterion, before) ON before = place - 1
            ) AS ordered
            GROUP BY level
            HAVING count(*) > 1
          ) AS draws)
    ) AND NOT EXISTS (
      -- A team plays in one pool and is level with one group.
      SELECT FROM jsonb_array_elements(ties) AS tie, jsonb_array_elements(tie -> 'teams') AS team
      GROUP BY team HAVING count(*) > 1)
  END;

-- A season is written whole, with everything below, in one transaction, and never changed.
CREATE TABLE seasons (
  -- The one it starts in: 2026 is the season 2026-2027.
  year smallint PRIMARY KEY,
  -- The sporting rules that made it, and that decided the ties below. Not the site's version.
  rules_version smallint NOT NULL,
  -- How the ties that touched a deciding place of the season before were ended. Here, since
  -- a team may have no row in this season, and a past season is never written again.
  tie_decisions jsonb NOT NULL,
  heights_measured_on date NOT NULL,
  CONSTRAINT seasons_year_four_digits CHECK (year BETWEEN 1000 AND 9999),
  CONSTRAINT seasons_rules_version_from_1 CHECK (rules_version >= 1),
  CONSTRAINT seasons_tie_decisions_whole CHECK (tie_decisions_whole(tie_decisions)),
  CONSTRAINT seasons_heights_measured_on_1_september
    CHECK ((extract(year FROM heights_measured_on), extract(month FROM heights_measured_on),
      extract(day FROM heights_measured_on)) = (year, 9, 1))
);

-- A division, for one category and gender, of a league, of a committee, or of neither: then
-- it is national.
CREATE TABLE championships (
  id integer PRIMARY KEY,
  season smallint NOT NULL REFERENCES seasons,
  league_id smallint REFERENCES leagues,
  committee_id smallint REFERENCES committees,
  level varchar(12) NOT NULL GENERATED ALWAYS AS (
    CASE
      WHEN committee_id IS NOT NULL THEN 'departmental'
      WHEN league_id IS NOT NULL THEN 'regional'
      ELSE 'national'
    END) STORED,
  category varchar(7) NOT NULL,
  gender varchar(6) NOT NULL,
  -- 1 is the highest of its organiser.
  division smallint NOT NULL,
  -- In each pool, the places that surely go up or down. Then those that all pools share:
  -- `up_shared` places for the next team of `up_rivals` pools, those of this championship
  -- and of others. The rivals to go down are always the pools of this championship.
  up_sure smallint NOT NULL,
  up_shared smallint NOT NULL,
  up_rivals smallint NOT NULL,
  down_sure smallint NOT NULL,
  down_shared smallint NOT NULL,
  CONSTRAINT championships_one_organiser CHECK (num_nonnulls(league_id, committee_id) <= 1),
  CONSTRAINT championships_category_known
    CHECK (category IN ('U11', 'U13', 'U15', 'U18', 'U21', 'Seniors')),
  CONSTRAINT championships_gender_known CHECK (gender IN ('male', 'female')),
  CONSTRAINT championships_division_from_1 CHECK (division >= 1),
  CONSTRAINT championships_places_not_negative
    CHECK (least(up_sure, up_shared, up_rivals, down_sure, down_shared) >= 0),
  -- As many shared places as rivals would be a sure one each.
  CONSTRAINT championships_fewer_shared_places_than_rivals
    CHECK (up_shared < up_rivals AND up_shared > 0 OR up_shared = 0 AND up_rivals = 0),
  CONSTRAINT championships_one_per_organiser_and_division
    UNIQUE NULLS NOT DISTINCT (season, category, gender, league_id, committee_id, division),
  -- What a pool copies.
  CONSTRAINT championships_copied_key UNIQUE (id, season, category, gender)
);

-- Season, category and gender are copied down to the teams, so that a key can refuse a
-- player of another one.
CREATE TABLE pools (
  id integer PRIMARY KEY,
  championship_id integer NOT NULL,
  letter varchar(1) NOT NULL,
  season smallint NOT NULL,
  category varchar(7) NOT NULL,
  gender varchar(6) NOT NULL,
  CONSTRAINT pools_letter_a_to_z CHECK (letter ~ '^[A-Z]$'),
  CONSTRAINT pools_same_as_championship FOREIGN KEY (championship_id, season, category, gender)
    REFERENCES championships (id, season, category, gender),
  CONSTRAINT pools_one_per_letter UNIQUE (championship_id, letter),
  CONSTRAINT pools_copied_key UNIQUE (id, season, category, gender)
);

-- A club's team for one season. The same club, category, gender and number is the same team
-- a season later.
CREATE TABLE teams (
  id integer PRIMARY KEY,
  club_id integer NOT NULL REFERENCES clubs,
  number smallint NOT NULL,
  pool_id integer NOT NULL,
  season smallint NOT NULL,
  category varchar(7) NOT NULL,
  gender varchar(6) NOT NULL,
  -- Why it is not where its place of the season before announced, if it is not.
  reason varchar(20),
  CONSTRAINT teams_number_from_1 CHECK (number >= 1),
  CONSTRAINT teams_reason_known CHECK (reason IN (
    'not_among_best', 'club_already_above', 'place_free', 'relegation_cancelled',
    'made_room', 'first_team_came_down', 'league_took_over', 'own_league_opened')),
  CONSTRAINT teams_same_as_pool FOREIGN KEY (pool_id, season, category, gender)
    REFERENCES pools (id, season, category, gender),
  CONSTRAINT teams_one_per_number UNIQUE (club_id, season, category, gender, number),
  -- What a match and a registration name.
  CONSTRAINT teams_pool_key UNIQUE (pool_id, id),
  CONSTRAINT teams_copied_key UNIQUE (id, club_id, season, category, gender)
);

COMMIT;
