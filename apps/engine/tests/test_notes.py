"""A release carries on the matches saved by itself and by the one before it."""

import copy
import json
from datetime import timedelta
from random import Random

import pytest
from tests.saved_matches import WANTED, at, committed, path

from engine.match.live import Live
from engine.match.notes import VERSION, Damaged

READ = [version for version in (VERSION - 1, VERSION) if version >= 1]
STOPPED = [one for version in READ for one in committed(version)]


@pytest.mark.parametrize("stopped", STOPPED, ids=lambda one: f"v{one.saved.engine_notes_version} {one.what}")
def test_a_match_saved_by_this_version_or_the_one_before_is_played_to_its_end(stopped):
    now = at(100_000)
    match = Live.resume(stopped.saved, stopped.teams, now, Random(1))
    plays = []
    while not match.over:
        now += timedelta(seconds=60)
        plays += match.advance(now)
        assert now < at(120_000)

    end = match.saved()
    assert plays[-1].kind == "quarter_end"
    assert sum(end.home_periods) != sum(end.away_periods)
    assert end.home_periods[: len(stopped.saved.home_periods) - 1] == stopped.saved.home_periods[:-1]
    assert match.plays == stopped.saved.engine_notes["plays"] + len(plays)


def shape(value):
    """Names and types, whatever the values. A name that may hold nothing is not looked into."""
    if isinstance(value, dict):
        return {name: shape(of) for name, of in value.items() if name != "at_the_line"}
    return type(value)


def test_what_the_notes_hold_changes_only_with_their_version():
    assert {one.what for one in committed(VERSION)} == set(WANTED)
    for one in committed(VERSION):
        assert one.saved.engine_notes_version == VERSION
        match = Live.resume(one.saved, one.teams, at(0), Random(1))
        assert shape(match.saved().engine_notes) == shape(one.saved.engine_notes), (
            f"The notes have changed: raise VERSION, read {path(VERSION).name} still, "
            "and write the new version's file with `python -m tests.saved_matches`."
        )


def places(value, here=()):
    """The way to each value, at any depth."""
    yield here
    inside = value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ()
    for name, of in inside:
        yield from places(of, (*here, name))


def changed(saved, place, change):
    notes = copy.deepcopy(saved.engine_notes)
    *way, last = place
    of = notes
    for name in way:
        of = of[name]
    change(of, last)
    return saved._replace(engine_notes=json.loads(json.dumps(notes)))


def wrong(value):
    def change(of, name):
        of[name] = value

    return change


CHANGES = {
    "removed": lambda of, name: of.pop(name),
    "a text": wrong("?"),
    "below zero": wrong(-1),
    "a half": wrong(0.5),
    "a list": wrong([[]]),
}


@pytest.mark.parametrize("change", CHANGES.values(), ids=CHANGES)
def test_damaged_notes_are_refused_wherever_the_damage_is(change):
    stopped = next(one for one in STOPPED if one.what == "a free throw to take")
    for place in places(stopped.saved.engine_notes):
        # An id less among the serious fouls cannot be told.
        if place and "serious" not in place:
            damaged, now, chance = changed(stopped.saved, place, change), at(0), Random(1)
            with pytest.raises(Damaged, match=f"Match {stopped.saved.match_id} "):
                Live.resume(damaged, stopped.teams, now, chance)


def test_a_row_that_contradicts_itself_is_refused():
    one = STOPPED[0]
    saved, stranger = one.saved, 999_999
    for damaged in (
        saved._replace(engine_notes_version=VERSION + 1),
        saved._replace(clock_seconds=saved.clock_seconds + 1),
        saved._replace(home_periods=[saved.home_periods[0] + 1, *saved.home_periods[1:]]),
        saved._replace(on_court=[stranger, *saved.on_court[1:]]),
        saved._replace(on_court=saved.on_court[1:]),
        saved._replace(player_ids=[stranger, *saved.player_ids[1:]]),
        saved._replace(statistics=saved.statistics[:-1]),
        saved._replace(engine_notes={**saved.engine_notes, "more": 1}),
    ):
        now, chance = at(0), Random(1)
        with pytest.raises(Damaged):
            Live.resume(damaged, one.teams, now, chance)
