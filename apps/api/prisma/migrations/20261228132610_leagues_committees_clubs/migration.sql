SET lock_timeout = '5s';

BEGIN;

CREATE EXTENSION unaccent WITH SCHEMA public;

-- What a search reads: lower case, no accent, anything but a letter or a digit as one
-- space. PostgreSQL's own unaccent() cannot fill a generated column, because its dictionary
-- could be another one tomorrow: this one is named. Change its rules, and every column
-- made with it has to be written again.
CREATE FUNCTION search_text(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
  RETURN trim(regexp_replace(lower(public.unaccent('public.unaccent'::regdictionary, value)), '[^a-z0-9]+', ' ', 'g'));

-- The real world, as the federation publishes it. No program writes these three tables.
CREATE TABLE leagues (
  id smallint PRIMARY KEY,
  code varchar(3) NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  address text NOT NULL,
  CONSTRAINT leagues_code_three_letters CHECK (code ~ '^[A-Z]{3}$'),
  CONSTRAINT leagues_name_not_blank CHECK (name ~ '[[:alnum:]]'),
  CONSTRAINT leagues_address_not_blank CHECK (address ~ '[[:alnum:]]')
);

CREATE TABLE committees (
  id smallint PRIMARY KEY,
  league_id smallint NOT NULL REFERENCES leagues,
  -- The department's: 01, 2A, 75.
  code varchar(2) NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  address text NOT NULL,
  CONSTRAINT committees_code_of_department CHECK (code ~ '^([0-9]{2}|2[AB])$'),
  CONSTRAINT committees_name_not_blank CHECK (name ~ '[[:alnum:]]'),
  CONSTRAINT committees_address_not_blank CHECK (address ~ '[[:alnum:]]')
);

CREATE TABLE clubs (
  id integer PRIMARY KEY,
  committee_id smallint NOT NULL REFERENCES committees,
  -- The federation's: three letters of the league, then seven digits.
  code varchar(10) NOT NULL UNIQUE,
  name text NOT NULL,
  short_name text NOT NULL,
  address text NOT NULL,
  postcode varchar(5) NOT NULL,
  town text NOT NULL,
  latitude numeric(8, 6) NOT NULL,
  longitude numeric(9, 6) NOT NULL,
  search_text text NOT NULL GENERATED ALWAYS AS
    (search_text(name || ' ' || short_name || ' ' || town || ' ' || postcode)) STORED,
  CONSTRAINT clubs_code_of_federation CHECK (code ~ '^[A-Z]{3}[0-9]{7}$'),
  CONSTRAINT clubs_name_not_blank CHECK (name ~ '[[:alnum:]]'),
  CONSTRAINT clubs_short_name_not_blank CHECK (short_name ~ '[[:alnum:]]'),
  CONSTRAINT clubs_address_not_blank CHECK (address ~ '[[:alnum:]]'),
  CONSTRAINT clubs_postcode_five_digits CHECK (postcode ~ '^[0-9]{5}$'),
  CONSTRAINT clubs_town_not_blank CHECK (town ~ '[[:alnum:]]'),
  CONSTRAINT clubs_latitude_on_earth CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT clubs_longitude_on_earth CHECK (longitude BETWEEN -180 AND 180)
);
CREATE INDEX clubs_committee_id_idx ON clubs (committee_id);

COMMIT;
