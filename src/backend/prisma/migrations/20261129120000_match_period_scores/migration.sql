-- Each period's points per side move onto the match: `home_period_scores` and
-- `away_period_scores`, Q1–Q4 then each overtime, written with the result
-- (compute_period_scores in the scheduler). Until now the frontend added them
-- up from the events.
--
-- Not one transaction, on purpose: the old backend and scheduler keep running
-- while this applies, and a transaction would hold the ALTER's exclusive lock
-- on `matches` for the whole backfill. Each statement is safe to commit alone.

-- A constant default makes this a catalogue change, not a table rewrite.
ALTER TABLE "matches"
    ADD COLUMN "home_period_scores" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    ADD COLUMN "away_period_scores" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

-- The backfill, from the events, the way the frontend counted them. A period is
-- matchClock's (start, buzzer] (modules/matches/match-period.ts): 600 s
-- quarters, then 300 s overtimes. A scoring event's points go to its main
-- player's team: the shooter, for a made shot or free throw. Every period
-- closes on a `quarter_end`, so each has a row, scoring or not.
UPDATE "matches" m
SET "home_period_scores" = s.home,
    "away_period_scores" = s.away
FROM (
    SELECT match_id,
           array_agg(home ORDER BY period) AS home,
           array_agg(away ORDER BY period) AS away
    FROM (
        SELECT e.match_id,
               CASE
                   WHEN c.elapsed <= 2400 THEN greatest(1, ceil(c.elapsed / 600.0))
                   ELSE 4 + ceil((c.elapsed - 2400) / 300.0)
               END::int AS period,
               COALESCE(SUM(pt.points) FILTER (WHERE p.team_id = m.home_team_id), 0)::int AS home,
               COALESCE(SUM(pt.points) FILTER (WHERE p.team_id = m.away_team_id), 0)::int AS away
        FROM "match_events" e
        JOIN "matches" m ON m.id = e.match_id
        LEFT JOIN "players" p ON p.id = e.player_id
        CROSS JOIN LATERAL (
            SELECT greatest(0, floor(extract(epoch FROM e.occurred_at - m.starts_at))) AS elapsed
        ) c
        CROSS JOIN LATERAL (
            SELECT CASE
                       WHEN e.event_type IN ('made_catch_and_shoot_three', 'made_step_back_three', '3_point_and_1') THEN 3
                       WHEN e.event_type IN ('made_layup', 'made_dunk', '2_point_int_and_1',
                                             'made_fadeaway', 'made_pull_up_jump_shot', '2_point_ext_and_1') THEN 2
                       WHEN e.event_type = 'free_throw_made' THEN 1
                       ELSE 0
                   END AS points
        ) pt
        WHERE m.status = 'completed' AND NOT m.forfeit
        GROUP BY e.match_id, 2
    ) per_period
    GROUP BY match_id
) s
WHERE m.id = s.match_id;

-- Both sides have a score for the same periods, and only a played match has
-- any. A played match may still have none here: one the old scheduler
-- completes while this deploys gets the default.
ALTER TABLE "matches" ADD CONSTRAINT "matches_period_scores_shape"
    CHECK (cardinality(home_period_scores) = cardinality(away_period_scores)
       AND (cardinality(home_period_scores) = 0 OR (status = 'completed' AND NOT forfeit)))
    NOT VALID;
ALTER TABLE "matches" VALIDATE CONSTRAINT "matches_period_scores_shape";
