-- A club's page reads the club's teams by club_id, which the
-- unique (pool_id, club_id, number) index cannot serve: without this index each
-- read scans every team.
CREATE INDEX "idx_teams_club_id" ON "teams" ("club_id");
