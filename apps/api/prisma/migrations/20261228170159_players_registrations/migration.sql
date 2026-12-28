SET lock_timeout = '5s';

BEGIN;

CREATE TABLE players (
  id integer PRIMARY KEY,
  name text NOT NULL,
  gender varchar(6) NOT NULL,
  -- Never sent to a visitor, at any age.
  birth_date date NOT NULL,
  position varchar(2) NOT NULL,
  search_text text NOT NULL GENERATED ALWAYS AS (search_text(name)) STORED,
  CONSTRAINT players_name_not_blank CHECK (name ~ '[[:alnum:]]'),
  CONSTRAINT players_gender_known CHECK (gender IN ('male', 'female')),
  -- A date type also holds the year 26 and "infinity".
  CONSTRAINT players_birth_date_in_our_time
    CHECK (birth_date BETWEEN '1900-01-01' AND '2999-12-31'),
  CONSTRAINT players_position_known CHECK (position IN ('PG', 'SG', 'SF', 'PF', 'C')),
  -- What a registration copies.
  CONSTRAINT players_copied_key UNIQUE (id, gender, birth_date)
);

-- A player's season: the club, the height, and the team if there is one.
CREATE TABLE registrations (
  player_id integer NOT NULL,
  season smallint NOT NULL REFERENCES seasons,
  club_id integer NOT NULL REFERENCES clubs,
  category varchar(7) NOT NULL,
  gender varchar(6) NOT NULL,
  birth_date date NOT NULL,
  -- On the season's `heights_measured_on`. The engine's alone: the API reads the next one.
  height_cm smallint NOT NULL,
  -- The height if the player was 18 or over on the day it was measured, 1 September of the
  -- season's first year (`seasons_heights_measured_on_1_september`). Worked out from that
  -- day and the birth date only, so turning 18 later never shows it.
  public_height_cm smallint GENERATED ALWAYS AS (
    CASE WHEN birth_date <= make_date(season - 18, 9, 1) THEN height_cm END) STORED,
  team_id integer,
  shirt smallint,
  PRIMARY KEY (player_id, season),
  CONSTRAINT registrations_category_known
    CHECK (category IN ('U11', 'U13', 'U15', 'U18', 'U21', 'Seniors')),
  CONSTRAINT registrations_height_100_to_230_cm CHECK (height_cm BETWEEN 100 AND 230),
  CONSTRAINT registrations_shirt_0_to_99 CHECK (shirt BETWEEN 0 AND 99),
  CONSTRAINT registrations_shirt_and_team_or_neither
    CHECK ((team_id IS NULL) = (shirt IS NULL)),
  CONSTRAINT registrations_same_as_player FOREIGN KEY (player_id, gender, birth_date)
    REFERENCES players (id, gender, birth_date),
  -- Checked only with a team: hence the keys and the category's own rule above.
  CONSTRAINT registrations_same_as_team FOREIGN KEY (team_id, club_id, season, category, gender)
    REFERENCES teams (id, club_id, season, category, gender),
  CONSTRAINT registrations_one_per_shirt UNIQUE (team_id, shirt)
);

COMMIT;
