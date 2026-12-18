-- The team an event belongs to when no player does, such as a timeout
-- (ADR 0008). Null on every other event.
--
-- Adding a nullable column with no default rewrites nothing. The foreign key
-- is added NOT VALID: enforced on every write from here on, and not checked
-- against the existing rows, which are all null and pass. A plain ADD
-- CONSTRAINT would scan the ~11 GB table under a lock that blocks the
-- scheduler's writes. The contract step validates it after the regeneration.
ALTER TABLE "match_events" ADD COLUMN "team_id" INTEGER;

ALTER TABLE "match_events" ADD CONSTRAINT "match_events_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
