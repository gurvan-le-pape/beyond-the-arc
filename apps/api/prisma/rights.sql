-- What the two programs may do in the database, whole: bta_api reads, bta_engine writes.
-- `migrate` applies this file each time it runs, after the migrations (deploy.sh), so a
-- database restored without its rights gets them back. A table that is not named here is
-- closed to both. Neither role owns anything, so neither can change a table's shape.

-- On a cluster CloudNativePG makes the two roles, in its own time on a new one
-- (infra/k8s/v1/base/database.yaml). Elsewhere a superuser runs this, and makes them.
DO $$
DECLARE
  program text;
BEGIN
  FOREACH program IN ARRAY ARRAY['bta_api', 'bta_engine'] LOOP
    IF (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
      BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN', program);
      EXCEPTION
        -- There already, or being made by a run on another database of the same server.
        WHEN duplicate_object OR unique_violation THEN NULL;
      END;
    END IF;
    FOR attempt IN 1..60 LOOP
      EXIT WHEN EXISTS (SELECT FROM pg_roles WHERE rolname = program);
      PERFORM pg_sleep(1);
    END LOOP;
  END LOOP;
END $$;

-- In one transaction: a program at work never sees the moment without rights.
BEGIN;

-- First nothing, so that a right taken out of this file is taken back. An extension keeps
-- its own.
DO $$
DECLARE
  relation regclass;
BEGIN
  FOR relation IN
    SELECT oid FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'S')
      AND pg_has_role(current_user, relowner, 'USAGE')
      AND NOT EXISTS (
        SELECT FROM pg_depend
        WHERE classid = 'pg_class'::regclass AND objid = pg_class.oid AND deptype = 'e')
  LOOP
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, bta_api, bta_engine', relation);
  END LOOP;
  -- PostgreSQL lets everyone make temporary tables, which fill the disk like others.
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC, bta_api, bta_engine', current_database());
END $$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, bta_api, bta_engine;

-- The real world, which no program writes.
GRANT SELECT ON leagues, committees, clubs TO bta_api, bta_engine;

-- A season is written once, whole, then never changed: no UPDATE and no DELETE.
GRANT SELECT ON seasons, championships, pools, teams, players TO bta_api;
GRANT SELECT, INSERT ON seasons, championships, pools, teams, players, registrations
  TO bta_engine;
-- Not `height_cm`, which may be a minor's: `public_height_cm` is the one to show. The birth
-- date is in the key that joins a registration to its player.
GRANT SELECT (player_id, season, club_id, category, gender, birth_date, public_height_cm,
  team_id, shirt) ON registrations TO bta_api;

-- The fixtures come with the season. Then only a match's state and result change.
GRANT SELECT ON matches TO bta_api;
GRANT SELECT, INSERT, UPDATE (status, home_score, away_score, home_periods, away_periods)
  ON matches TO bta_engine;

-- A match being played: its row is written over and over, then removed with its plays, which
-- never change. The engine's notes are its own, and the time a play was written is the
-- database's.
GRANT SELECT (match_id, clock_seconds, home_periods, away_periods, period, home_score,
  away_score, on_court, player_ids, statistics) ON live_matches TO bta_api;
GRANT SELECT, INSERT, DELETE, UPDATE (clock_seconds, home_periods, away_periods, on_court,
  player_ids, statistics, engine_notes_version, engine_notes) ON live_matches TO bta_engine;
GRANT SELECT ON live_plays TO bta_api;
GRANT SELECT, INSERT (match_id, number, kind, side, player_id, other_player_id, x_cm, y_cm,
  period, clock_seconds, home_score, away_score, occurred_at) ON live_plays TO bta_engine;

-- What stays of a finished match is written once.
GRANT SELECT ON match_plays, player_match_statistics TO bta_api;
GRANT SELECT, INSERT ON match_plays, player_match_statistics TO bta_engine;

COMMIT;
