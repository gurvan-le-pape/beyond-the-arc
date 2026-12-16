-- Lets the monitoring count late and failed matches without reading the whole
-- table: the scheduler's partial index now covers every match not completed.
-- The scheduler's polling query uses it as before. Built under another name
-- first, so the index is never missing.
BEGIN;

CREATE INDEX "idx_matches_unfinished" ON "matches" ("status", "starts_at") WHERE "status" <> 'completed';
DROP INDEX "idx_matches_status_starts_at";
ALTER INDEX "idx_matches_unfinished" RENAME TO "idx_matches_status_starts_at";

-- CloudNativePG's metrics exporter connects as this role, which reads no
-- application table by default (infra/k8s/database/base/match-queries.yaml).
-- The role exists only on the clusters, not under Compose or in CI.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'cnpg_metrics_exporter') THEN
    GRANT SELECT ("status", "starts_at") ON "matches" TO cnpg_metrics_exporter;
  END IF;
END
$$;

COMMIT;
