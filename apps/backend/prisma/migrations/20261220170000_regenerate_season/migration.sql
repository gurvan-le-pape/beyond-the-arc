-- Empties every table the scheduler generates, for the live engine (ADR 0008,
-- Rollout 3) to set the season up again on the current schedule and replay its
-- past: every match whose kickoff is more than 3 hours past is played whole by
-- the engine, its events dated from its kickoff and inserted now. Clubs and the
-- geography come from migrations and stay.
--
-- One statement, so it is atomic without an explicit transaction. No CASCADE:
-- a foreign key from a table not listed here fails the statement rather than
-- emptying that table too. No RESTART IDENTITY: the new season's teams,
-- players and matches take ids after the old ones, so a link to an old one
-- finds nothing rather than another team.
TRUNCATE TABLE
  match_events,
  matches,
  players,
  teams,
  pools,
  championships;
