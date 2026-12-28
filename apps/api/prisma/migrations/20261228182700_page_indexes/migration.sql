-- A plain CREATE INDEX blocks writes while it reads the table: this runs before the first
-- season, on empty tables.
-- squawk-ignore-file require-concurrent-index-creation
SET lock_timeout = '5s';

-- What the pages look for and no key finds. Already found by one: the teams of a pool or of
-- a club, the matches a team plays at home, the players of a team, the statistics of a match.
BEGIN;

CREATE EXTENSION pg_trgm WITH SCHEMA public;

CREATE INDEX matches_pool_id_idx ON matches (pool_id);
CREATE INDEX matches_away_team_id_idx ON matches (away_team_id);
CREATE INDEX matches_starts_at_idx ON matches (starts_at);
-- Only the matches that are not over: to come, being played or without a result.
CREATE INDEX matches_unfinished_idx ON matches (status, starts_at)
  WHERE status <> 'finished' AND status <> 'forfeit';

-- A club's page lists its players without a team. Those with one are found by it.
CREATE INDEX registrations_without_team_idx ON registrations (club_id)
  WHERE team_id IS NULL;

-- Finds letters anywhere in a name, from three of them.
CREATE INDEX players_search_text_idx ON players USING gin (search_text gin_trgm_ops);

CREATE INDEX player_match_statistics_player_id_idx ON player_match_statistics (player_id);

COMMIT;
