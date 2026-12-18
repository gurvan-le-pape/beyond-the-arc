-- Timeouts (ADR 0008): a new event type, called by a team rather than a
-- player, so a timeout names its team in `team_id`, and only a timeout does.
--
-- Both rules are added NOT VALID, inside one transaction so that no write
-- lands between the drop and the add: each is enforced on every write from
-- here on, without the scan of the ~11 GB table a validated ADD would make
-- under a lock that blocks the scheduler. Every existing row passes both: no
-- row is a timeout and every `team_id` is null. The contract step validates
-- them after the regeneration, with the clock rules.
BEGIN;

ALTER TABLE "match_events" DROP CONSTRAINT "match_events_event_type_check";

ALTER TABLE "match_events" ADD CONSTRAINT "match_events_event_type_check"
    CHECK (event_type IN (
        'tip_off',
        'traveling', 'carrying', 'double_dribble', 'bad_pass', 'steal', 'shot_clock_violation', 'offensive_foul', 'quarter_end',
        'blocking_foul', 'pushing_foul', 'reaching_foul', 'charging_foul', 'illegal_screen', 'technical_foul',
        'made_layup', 'made_dunk', 'made_fadeaway', 'made_pull_up_jump_shot', 'made_catch_and_shoot_three', 'made_step_back_three',
        'missed_layup', 'missed_dunk', 'missed_fadeaway', 'missed_pull_up_jump_shot', 'missed_catch_and_shoot_three', 'missed_step_back_three',
        'blocked_shot',
        'offensive_rebound', 'defensive_rebound',
        'free_throw_made', 'free_throw_missed',
        '3_point_shooting_foul', '2_point_ext_shooting_foul', '2_point_int_shooting_foul',
        '3_point_and_1', '2_point_ext_and_1', '2_point_int_and_1',
        'inbound',
        'substitution',
        'timeout'
    )) NOT VALID;

ALTER TABLE "match_events" ADD CONSTRAINT "match_events_team_only_for_timeouts"
    CHECK ((event_type = 'timeout') = (team_id IS NOT NULL)) NOT VALID;

COMMIT;
