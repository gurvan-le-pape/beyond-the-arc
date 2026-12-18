-- The expand step of ADR 0008: what the live engine writes, added so that the
-- batch scheduler still running keeps working on it.
--
-- `live` joins the match statuses. The swap is one transaction, so no write
-- ever sees the column without a status rule. The new rule is added NOT VALID,
-- which takes the ACCESS EXCLUSIVE lock only for an instant, then validated
-- after the COMMIT under SHARE UPDATE EXCLUSIVE, which lets the API and the
-- scheduler read and write during the scan (as 20261103120100 did).
BEGIN;
ALTER TABLE "matches" DROP CONSTRAINT "matches_status_check";
ALTER TABLE "matches" ADD CONSTRAINT "matches_status_check"
    CHECK (status IN ('scheduled', 'generating', 'live', 'completed', 'failed')) NOT VALID;
COMMIT;
ALTER TABLE "matches" VALIDATE CONSTRAINT "matches_status_check";

-- The game clock and the write time of an event. Adding a column with no
-- default rewrites nothing, whatever the table's size.
--
-- `inserted_at` has no default yet: the batch scheduler writes every event at
-- tip-off with `occurred_at` up to ~45 minutes ahead, so a default of now()
-- would fail its inserts on match_events_not_ahead. It leaves the column null,
-- which the rule lets through; the engine writes it, and the contract step
-- gives it its default once the batch scheduler is gone.
ALTER TABLE "match_events" ADD COLUMN "period" SMALLINT;
ALTER TABLE "match_events" ADD COLUMN "clock_seconds" SMALLINT;
ALTER TABLE "match_events" ADD COLUMN "inserted_at" TIMESTAMPTZ;

-- NOT VALID: enforced on every write from here on, and not checked against
-- the existing rows, where all three columns are null and pass. Validating
-- would read ~11 GB to learn that; the contract step validates after the
-- regeneration, when the table holds only the engine's rows.
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_clock_paired"
    CHECK ((period IS NULL) = (clock_seconds IS NULL)) NOT VALID;
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_clock_range"
    CHECK (period >= 1 AND clock_seconds >= 0) NOT VALID;
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_not_ahead"
    CHECK (occurred_at <= inserted_at) NOT VALID;
