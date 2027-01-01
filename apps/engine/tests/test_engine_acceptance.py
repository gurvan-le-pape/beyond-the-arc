"""The comparison run by hand when the play changes: it lets the same basketball through, and
stops another."""

import copy
import json

import pytest
from tests.engine_acceptance import BASELINE, compare


@pytest.fixture
def baseline():
    return json.loads(BASELINE.read_text())


def failed(before, after):
    return {check.name for check in compare(before, after) if not check.passed}


def test_the_same_matches_pass(baseline):
    assert not failed(baseline, baseline)


def test_another_basketball_is_stopped(baseline):
    other = copy.deepcopy(baseline)
    other["team_games"]["assists"]["mean"] *= 0.92
    other["team_games"]["fouls"]["mean"] *= 1.01
    other["overtime_rate"] += 0.016
    other["total_points"] = [points + 2 for points in baseline["total_points"]]
    other["margins"] = [margin * 1.2 for margin in baseline["margins"]]

    assert failed(baseline, other) == {"assists", "overtime_rate", "total_points", "margins"}
