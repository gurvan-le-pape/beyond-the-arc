from random import Random
from statistics import mean

from tests.sample import team

from engine.match.coach import Coach, Player

REGULATION = 2400


def rotation(players, seed):
    """Who starts, and the seconds of each, with the bench looked at every second."""
    coach = Coach(players, Random(seed))
    starters = list(coach.on_court)
    seconds = dict.fromkeys(players, 0)
    for second in range(REGULATION):
        coach.substitutions(second)
        for player in coach.on_court:
            seconds[player] += 1
    return starters, seconds


def test_the_best_at_each_position_start():
    for first_id in range(0, 5000, 50):
        players = team(first_id)
        starters, _ = rotation(players, 1)
        assert sorted(player.position for player in starters) == ["C", "PF", "PG", "SF", "SG"]
        for starter in starters:
            others = [player.level for player in players if player.position == starter.position]
            assert starter.level == max(others)


def test_a_team_without_a_position_starts_its_best_others():
    levels = [1.3, 1.2, 1.1, 1.0, 0.9, 0.8, 0.75, 0.7]
    players = [Player(number, "PG", level) for number, level in enumerate(levels)]
    players[-1] = players[-1]._replace(position="C")

    starters, _ = rotation(players, 1)

    assert set(starters) == {*players[:4], players[-1]}


def test_starters_play_most_of_the_match_and_the_last_of_the_bench_little():
    starting, last = [], []
    for first_id in range(0, 5000, 50):
        starters, seconds = rotation(team(first_id), first_id)
        starting += [seconds[player] / 60 for player in starters]
        last += [minutes / 60 for minutes in sorted(seconds.values())[:3]]
    assert mean(starting) > 25
    assert mean(last) < 6


def test_eight_players_share_the_whole_match():
    _, seconds = rotation(team(1)[:8], 3)
    assert sum(seconds.values()) == 5 * REGULATION
    assert all(seconds.values())


def test_five_players_play_it_all():
    _, seconds = rotation(team(1)[:5], 3)
    assert set(seconds.values()) == {REGULATION}


def test_nobody_comes_on_in_overtime():
    coach = Coach(team(1), Random(2))
    assert not any(coach.substitutions(second) for second in range(REGULATION, REGULATION + 900))


def test_a_change_waits_for_a_moment_allowed_and_does_not_delay_the_next():
    """Due between 120 and 240 seconds, and the next one as long after that, not after it is made."""
    for seed in range(50):
        coach = Coach(team(1), Random(seed))
        assert not coach.substitutions(119)
        assert coach.substitutions(300)
        assert coach.substitutions(480)


def test_who_is_sent_off_never_returns_and_the_furthest_behind_comes_on_even_in_overtime():
    for now in (500, REGULATION + 100):
        coach = Coach(team(1), Random(2))
        off = coach.on_court[1]
        behind = max(coach._bench, key=coach._target.__getitem__)
        assert coach.send_off(off, now) == (off, behind)
        assert len(coach.on_court) == 5
        assert coach.players_left == 11
        for second in range(now, REGULATION):
            coach.substitutions(second)
            assert off not in coach.on_court


def test_a_team_whose_bench_is_empty_goes_on_with_fewer():
    coach = Coach(team(1)[:6], Random(2))
    for left in (5, 4, 3, 2):
        off = coach.on_court[0]
        off, on = coach.send_off(off, 300)
        assert (on is None) == (left < 5)
        assert len(coach.on_court) == coach.players_left == left
    assert not any(coach.substitutions(second) for second in range(300, REGULATION))
