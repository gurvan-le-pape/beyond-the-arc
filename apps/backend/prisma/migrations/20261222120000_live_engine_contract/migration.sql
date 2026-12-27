-- The contract step of ADR 0008: the schema stops allowing what only the batch
-- scheduler wrote. Every release since the live engine became the default works
-- on it: the engine writes `live`, and every event with its clock and its
-- write time.
--
-- `generating` leaves the match statuses. As when `live` joined them
-- (20261218140000), the swap is one transaction, so no write ever sees the
-- column without a rule, and the scan comes after it, under a lock that lets
-- reads and writes through.
BEGIN;
ALTER TABLE "matches" DROP CONSTRAINT "matches_status_check";
ALTER TABLE "matches" ADD CONSTRAINT "matches_status_check"
    CHECK (status IN ('scheduled', 'live', 'completed', 'failed')) NOT VALID;
COMMIT;
ALTER TABLE "matches" VALIDATE CONSTRAINT "matches_status_check";

-- Every event has its game clock and its write time. SET NOT NULL would hold
-- off every read of the table while it scans it; a NOT NULL constraint added
-- NOT VALID takes that lock for an instant. The names are the ones SET NOT NULL
-- would give.
ALTER TABLE "match_events"
    ADD CONSTRAINT "match_events_period_not_null" NOT NULL "period" NOT VALID,
    ADD CONSTRAINT "match_events_clock_seconds_not_null" NOT NULL "clock_seconds" NOT VALID,
    ADD CONSTRAINT "match_events_inserted_at_not_null" NOT NULL "inserted_at" NOT VALID;

-- These three, and the rules added NOT VALID by 20261218140000, 20261218160000
-- and 20261218180000. One statement, so the table is read once for all but the
-- foreign key, which is a query of its own. A row that breaks a rule fails the
-- migration, and the deploy with it; every rule stays enforced on new writes.
ALTER TABLE "match_events"
    VALIDATE CONSTRAINT "match_events_period_not_null",
    VALIDATE CONSTRAINT "match_events_clock_seconds_not_null",
    VALIDATE CONSTRAINT "match_events_inserted_at_not_null",
    VALIDATE CONSTRAINT "match_events_clock_range",
    VALIDATE CONSTRAINT "match_events_not_ahead",
    VALIDATE CONSTRAINT "match_events_event_type_check",
    VALIDATE CONSTRAINT "match_events_team_only_for_timeouts",
    VALIDATE CONSTRAINT "match_events_team_id_fkey";

-- Both columns NOT NULL say more than this did.
ALTER TABLE "match_events" DROP CONSTRAINT "match_events_clock_paired";
