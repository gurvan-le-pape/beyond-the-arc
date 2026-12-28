"""The first season's players: as many as real clubs have, of every position, right for their age."""

import random
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date, timedelta
from itertools import pairwise
from statistics import mean

import pytest

from engine.season.names import draw_name
from engine.season.players import first_registrations
from engine.shared.ages import category_of
from engine.shared.players import POSITIONS, level_of

SEASON = 2026
CLUBS = range(1, 1501)

# Players of an average club by the age reached in 2026, worked out by hand: the teams three
# committees entered in 2024-25, for 267 clubs, at 11.3 players each. From 18 to 20, what
# Morbihan registered in 69 clubs, taken off the seniors: 8 in 10 men, every woman.
AVERAGE_CLUB = {
    ("male", 9, 10): 16.38, ("female", 9, 10): 13.67,
    ("male", 11, 12): 13.67, ("female", 11, 12): 11.26,
    ("male", 13, 14): 13.63, ("female", 13, 14): 9.56,
    ("male", 15, 17): 13.08, ("female", 15, 17): 9.65,
    ("male", 18, 20): 2.99, ("female", 18, 20): 2.26,
    ("male", 21, 38): 10.56, ("female", 21, 38): 7.69,
}


@pytest.fixture(scope="module")
def registrations():
    return first_registrations(CLUBS, SEASON)


def group_of(registration):
    age = SEASON - registration.player.birth_date.year
    return next(g for g in AVERAGE_CLUB if g[0] == registration.player.gender and g[1] <= age <= g[2])


def test_each_age_group_has_its_share_of_the_players(registrations):
    counts = Counter(map(group_of, registrations))
    average_club = sum(AVERAGE_CLUB.values())

    # The size of the clubs moves the total, not the shares.
    assert len(registrations) / len(CLUBS) == pytest.approx(average_club, rel=0.06)
    for group, players in AVERAGE_CLUB.items():
        assert counts[group] / len(registrations) == pytest.approx(players / average_club, rel=0.06)


def test_every_club_gets_its_own_size(registrations):
    sizes = sorted(Counter(r.club_id for r in registrations).values())

    assert len(sizes) == len(CLUBS)
    assert sizes[len(sizes) // 10] < 0.5 * mean(sizes)
    assert sizes[-len(sizes) // 10] > 1.6 * mean(sizes)


def test_a_club_has_as_many_of_each_position_in_each_age_group(registrations):
    clubs = defaultdict(Counter)
    for registration in registrations:
        clubs[registration.club_id, group_of(registration)][registration.player.position] += 1

    for (_, (_, youngest, _)), positions in clubs.items():
        held = [positions[position] for position in POSITIONS]
        # The seniors first fill what those of 18 to 20 lack, one of each at most.
        assert max(held) - min(held) <= (2 if youngest == 21 else 1)
    everybody = Counter(r.player.position for r in registrations)
    for position in POSITIONS:
        assert everybody[position] / len(registrations) == pytest.approx(0.2, abs=0.005)


def test_the_seniors_fill_the_positions_that_those_of_18_to_20_lack(registrations):
    clubs = defaultdict(Counter)
    for registration in registrations:
        if SEASON - registration.player.birth_date.year >= 18:
            clubs[registration.club_id, registration.player.gender][registration.player.position] += 1

    for positions in clubs.values():
        held = [positions[position] for position in POSITIONS]
        assert max(held) - min(held) <= 1


def test_a_registration_says_the_category_of_the_player(registrations):
    for r in registrations:
        assert r.season == SEASON
        assert r.category == category_of(r.player.birth_date.year, r.player.gender, SEASON)


def test_every_age_and_every_day_of_the_year_is_met(registrations):
    birth_dates = {r.player.birth_date for r in registrations}

    assert {SEASON - day.year for day in birth_dates} == set(range(9, 39))
    # 2016 is a leap year.
    children = {day for day in birth_dates if day.year == 2016}
    assert children == {date(2016, 1, 1) + timedelta(days=n) for n in range(366)}


def test_there_are_fewer_seniors_at_each_age(registrations):
    ages = Counter(SEASON - r.player.birth_date.year for r in registrations)

    assert all(ages[a] > ages[b] for a, b in pairwise(range(21, 39, 3)))


def test_heights_follow_the_position_and_stop_at_18(registrations):
    heights = defaultdict(list)
    for r in registrations:
        heights[r.player.gender, r.category, r.player.position].append(r.height_cm)

    for gender in ("male", "female"):
        for category in ("U11", "U13", "U15", "U18", "Seniors"):
            usual = [mean(heights[gender, category, position]) for position in POSITIONS]
            assert usual == sorted(usual)
    assert mean(heights["male", "Seniors", "C"]) == pytest.approx(195, abs=1)
    assert mean(heights["male", "U21", "C"]) == pytest.approx(195, abs=1)
    assert mean(heights["male", "U11", "PG"]) == pytest.approx(134, abs=1)
    assert mean(heights["female", "Seniors", "PG"]) == pytest.approx(165, abs=1)
    # What the database accepts.
    assert all(100 <= r.height_cm <= 230 for r in registrations)
    # Nobody is measured at the end of a scale more often than just before it.
    tallest = Counter(heights["male", "Seniors", "C"])
    assert tallest[200] < tallest[196]


def test_players_are_numbered_from_1(registrations):
    assert [r.player.id for r in registrations] == list(range(1, len(registrations) + 1))


def test_nobody_shares_a_name_in_a_club(registrations):
    names = Counter((r.club_id, r.player.name) for r in registrations)

    assert names.most_common(1)[0][1] == 1


def test_a_first_name_fits_the_gender_and_the_year_of_birth(registrations):
    given = defaultdict(Counter)
    for r in registrations:
        age = SEASON - r.player.birth_date.year
        when = "child" if age <= 11 else "adult" if age >= 32 else "between"
        given[r.player.gender, when][r.player.name.split()[0]] += 1

    # In France, the first of each was common from 2015 to 2019, the other from 1985 to 1994.
    assert given["male", "child"]["Gabriel"] > 100
    assert given["male", "child"]["Sébastien"] == 0
    assert given["female", "child"]["Jade"] > 100
    assert given["female", "child"]["Aurélie"] == 0
    assert given["male", "adult"]["Nicolas"] > 50
    assert given["male", "adult"]["Gabriel"] < given["male", "adult"]["Nicolas"] / 5
    assert given["female", "adult"]["Aurélie"] > 20
    assert given["female", "adult"]["Jade"] == 0


def test_a_name_has_one_spelling(registrations):
    def plain(name):
        letters = unicodedata.normalize("NFD", name)
        return "".join(letter for letter in letters if not unicodedata.combining(letter)).lower()

    spellings = defaultdict(set)
    for r in registrations:
        # A first name apart from a last name: Roméo and Romeo are both right.
        for kind, name in enumerate(r.player.name.split(maxsplit=1)):
            spellings[kind, plain(name)].add(name)

    assert [names for names in spellings.values() if len(names) > 1] == []


def test_the_last_names_are_those_of_todays_players(registrations):
    last_names = {r.player.name.split(maxsplit=1)[1] for r in registrations}

    # Common among those born since 1971, not in the whole twentieth century.
    assert {"Diallo", "Traoré", "Benali", "Yilmaz"} <= last_names
    assert len(last_names) == 3000
    # Left out: with some first names, the whole name of a murdered child.
    assert not {"De Araujo", "Villemin"} & last_names


def test_a_name_starts_with_a_capital_and_goes_on_without(registrations):
    words = {word for r in registrations for word in re.split(r"[ '-]", r.player.name)}

    # "homme" is in Prud'homme.
    assert [word for word in words if word != word.capitalize()] == ["homme"]


@pytest.mark.parametrize("gender", ["male", "female"])
@pytest.mark.parametrize("birth_year", [1988, 2002, 2017])
def test_first_names_are_drawn_among_150(gender, birth_year):
    chance = random.Random(1)
    drawn = {draw_name(chance, gender, birth_year).split()[0] for _ in range(20000)}

    assert len(drawn) == 150


@pytest.mark.parametrize(("birth_year", "same_as"), [(1950, 1985), (2060, 2025)])
def test_a_year_outside_the_file_takes_the_nearest(birth_year, same_as):
    drawn = draw_name(random.Random(1), "female", birth_year)

    assert drawn == draw_name(random.Random(1), "female", same_as)


def test_the_same_clubs_and_season_give_the_same_players():
    clubs = [31, 4, 15]
    # What the rest of the program draws must not matter.
    random.seed(1)
    once = first_registrations(clubs, SEASON)
    random.seed(2)

    assert first_registrations(reversed(clubs), SEASON) == once
    assert first_registrations(clubs, SEASON + 1) != once


def test_a_level_never_changes():
    # Written down once: another figure here changes every player's career.
    assert [round(level_of(player), 6) for player in (1, 2, 468947)] == [
        0.780619, 1.273621, 0.998196,
    ]


def test_levels_are_spread_evenly_around_1():
    levels = [level_of(player) for player in range(1, 20001)]

    assert mean(levels) == pytest.approx(1, abs=0.01)
    assert min(levels) >= 0.7
    assert max(levels) <= 1.3
    assert sum(level > 1.15 for level in levels) / len(levels) == pytest.approx(0.25, abs=0.02)
