-- What the scheduler writes, granted to bta_engine, the role it connects as on the
-- clusters (infra/k8s/database/base/cluster.yaml). The role reads every table through
-- pg_read_all_data; these are its only writes: season setup inserts championships, pools,
-- teams, players and the season's matches, and the live engine inserts match events and
-- updates matches (status, then the result). Nothing deletes. bta_api, the API's role,
-- is granted nothing: PostgreSQL refuses any write from the API.
--
-- A table the scheduler starts writing needs its grant here, in the migration that
-- creates the need. The roles exist only on the clusters, not under Compose or in CI.
BEGIN;

DO $$
DECLARE
  written TEXT;
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'bta_engine') THEN
    FOREACH written IN ARRAY ARRAY['championships', 'pools', 'teams', 'players', 'matches', 'match_events'] LOOP
      EXECUTE format('GRANT INSERT ON %I TO bta_engine', written);
      EXECUTE format('GRANT USAGE ON SEQUENCE %s TO bta_engine', pg_get_serial_sequence(written, 'id'));
    END LOOP;
    GRANT UPDATE ON "matches" TO bta_engine;
  END IF;
END
$$;

COMMIT;
