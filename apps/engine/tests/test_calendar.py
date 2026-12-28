"""Rounds, weekends and hours, on dates read on a calendar."""

from collections import Counter
from datetime import UTC, date, datetime, timedelta
from itertools import groupby, permutations

import pytest

from engine.season.calendar import fixtures_of, playing_weeks, rounds_of
from engine.season.championships import Championship, Places
from engine.season.pools import Entry

SIZES = range(8, 16)


def pool(size, start=1):
    return [Entry(club, 1) for club in range(start, start + size)]


def championship(category, *sizes, number=1):
    return Championship(
        category, "female", 1, None, number, [pool(size, 100 * place + 1) for place, size in enumerate(sizes)],
        Places(), Places(),
    )


def dates(*championships, season=2026):
    """The days each pool plays, in order."""
    return [sorted({f.starts_at.date() for f in fixtures}) for _, _, fixtures in fixtures_of(championships, season)]


@pytest.mark.parametrize("size", SIZES)
def test_each_team_plays_once_a_round_and_every_other_twice(size):
    teams = pool(size)
    rounds = rounds_of(teams)

    assert Counter(match for matches in rounds for match in matches) == Counter(permutations(teams, 2))
    for matches in rounds:
        playing = [team for match in matches for team in match]
        assert len(set(playing)) == len(playing) == size - size % 2


@pytest.mark.parametrize("size", SIZES)
def test_the_return_leg_is_the_first_one_at_the_others(size):
    rounds = rounds_of(pool(size))
    half = len(rounds) // 2

    assert half == size - 1 + size % 2
    assert rounds[half:] == [[(away, home) for home, away in matches] for matches in rounds[:half]]


@pytest.mark.parametrize("size", SIZES)
def test_no_team_is_long_at_home_or_away(size):
    rounds = rounds_of(pool(size))
    for team in pool(size):
        at_home = [home == team for matches in rounds for home, away in matches if team in (home, away)]
        assert max(len(list(run)) for _, run in groupby(at_home)) <= (2 if size % 2 else 3)
        first_leg = at_home[: size - 1]
        assert abs(2 * sum(first_leg) - len(first_leg)) <= 1


def test_the_weeks_of_2026():
    weeks = playing_weeks(2026)

    assert len(weeks) == 30
    saturdays = [monday + timedelta(days=5) for monday in weeks]
    assert (saturdays[0], saturdays[-1]) == (date(2026, 9, 26), date(2027, 5, 1))
    assert date(2026, 12, 19) in saturdays
    assert not {date(2026, 12, 26), date(2027, 1, 2)} & set(saturdays)
    assert date(2027, 1, 9) in saturdays


def test_two_weekends_off_every_winter():
    for season in range(2025, 2065):
        saturdays = [monday + timedelta(days=5) for monday in playing_weeks(season)]
        assert len(saturdays) == 30
        gaps = [(after - before).days for before, after in zip(saturdays, saturdays[1:], strict=False)]
        assert Counter(gaps) == {7: 28, 21: 1}
        assert date(season, 9, 25) <= saturdays[0] <= date(season, 10, 2)
        assert date(season + 1, 4, 30) <= saturdays[-1] <= date(season + 1, 5, 7)


def test_the_saturday_says_whether_a_weekend_is_off():
    saturdays = {monday + timedelta(days=5) for monday in playing_weeks(2028)}

    # 23 December 2028 and 6 January 2029 are Saturdays.
    assert date(2028, 12, 23) in saturdays
    assert not {date(2028, 12, 30), date(2029, 1, 6)} & saturdays


def test_a_small_pool_plays_every_other_week():
    [days] = dates(championship("U15", 8))

    assert days[:3] == [date(2026, 9, 26), date(2026, 10, 10), date(2026, 10, 24)]
    assert days[-1] == date(2027, 4, 10)
    assert len(days) == 14


def test_a_pool_of_fifteen_plays_every_week():
    [days] = dates(championship("U15", 15))

    assert len(days) == 30


def test_a_pool_too_large_for_the_season_is_refused():
    pools = [championship("U15", 15), championship("U15", 17)]

    with pytest.raises(ValueError, match="34 rounds do not fit in 30 weekends"):
        fixtures_of(pools, 2026)


def test_rounds_between_two_weeks_go_to_the_one_before_or_the_next():
    nine = championship("U15", 9)
    early, late, *others = dates(nine, nine, nine, nine)

    saturdays = [monday + timedelta(days=5) for monday in playing_weeks(2026)]
    # 18 rounds over 30 weekends: 29/17 of a week from one to the next.
    assert early[:11] == [saturdays[week] for week in (0, 1, 3, 5, 6, 8, 10, 11, 13, 15, 17)]
    assert late[:11] == [saturdays[week] for week in (0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18)]
    assert others == [early, late]


def test_one_championship_in_two_plays_in_other_weeks():
    early, late = dates(championship("U15", 12), championship("U15", 12))

    assert (early[0], early[-1]) == (late[0], late[-1]) == (date(2026, 9, 26), date(2027, 5, 1))
    assert len(early) == len(late) == 22
    assert len(set(early) | set(late)) == 30


def test_the_pools_of_a_championship_play_the_same_weeks():
    first, second = dates(championship("U15", 12, 12))

    assert first == second


@pytest.mark.parametrize(
    ("category", "hours"),
    [
        ("U11", {(6, 13, 30)}), ("U13", {(6, 15, 30)}), ("U15", {(6, 17, 30)}), ("U18", {(7, 10, 30)}),
        ("U21", {(7, 13, 30)}),
    ],
)
def test_the_hour_is_that_of_paris_in_summer_and_in_winter(category, hours):
    [(_, _, fixtures)] = fixtures_of([championship(category, 12)], 2026)

    assert {(f.starts_at.isoweekday(), f.starts_at.hour, f.starts_at.minute) for f in fixtures} == hours
    assert {f.starts_at.utcoffset() for f in fixtures} == {timedelta(hours=1), timedelta(hours=2)}


def test_a_first_match_in_utc():
    [(_, _, fixtures)] = fixtures_of([championship("U13", 8)], 2026)

    assert fixtures[0].starts_at.astimezone(UTC) == datetime(2026, 9, 26, 13, 30, tzinfo=UTC)
    assert [f.round for f in fixtures] == sorted([*range(1, 15)] * 4)


def test_half_the_pools_of_seniors_play_on_sunday():
    pools = fixtures_of([championship("Seniors", 8), championship("Seniors", 8, 8), championship("Seniors", 8)], 2026)

    hours = [{(f.starts_at.isoweekday(), f.starts_at.hour, f.starts_at.minute) for f in fixtures} for *_, fixtures in pools]
    assert hours == [{(6, 20, 30)}, {(7, 15, 30)}] * 2
