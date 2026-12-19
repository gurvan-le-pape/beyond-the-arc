"""Every match is played on a weekend, at its category's tip-off, and a pool's matchday
count follows from its team count."""

from datetime import timedelta
from itertools import pairwise

from config import CATEGORIES
from utils.schedule_utils import (
    CATEGORY_SLOTS,
    PARIS,
    build_round_robin_schedule,
    compute_matchday_datetime,
)

# Longer than any match lasts (about 1h30 on average).
MATCH_LENGTH = timedelta(hours=1, minutes=45)


def tip_offs(category):
    # 2026-2027 starts in ISO week 39 and runs 22 matchdays, across the
    # October and March DST changes and into the next year.
    for pool_id in range(1, 400):
        for matchday in range(1, 23):
            yield compute_matchday_datetime(39, 2026, matchday, pool_id, category).astimezone(PARIS)


def test_every_category_has_a_slot():
    assert set(CATEGORY_SLOTS) == set(CATEGORIES)


def test_matches_are_played_on_saturday_or_sunday():
    days = {starts_at.strftime("%A") for category in CATEGORIES for starts_at in tip_offs(category)}
    assert days == {"Saturday", "Sunday"}


def test_tip_off_is_the_category_local_time_on_both_sides_of_dst():
    for category, slots in CATEGORY_SLOTS.items():
        times = {(starts_at.isoweekday(), starts_at.hour, starts_at.minute) for starts_at in tip_offs(category)}
        assert times == set(slots), category


def test_senior_pools_split_between_the_two_days_and_keep_theirs():
    days = {
        pool_id: {
            compute_matchday_datetime(39, 2026, matchday, pool_id, "Seniors").astimezone(PARIS).isoweekday()
            for matchday in range(1, 23)
        }
        for pool_id in range(1, 400)
    }
    assert all(len(pool_days) == 1 for pool_days in days.values())
    assert {6, 7} == {day for pool_days in days.values() for day in pool_days}


def test_no_two_slots_overlap():
    # The live engine plays one slot at a time: a slot starts after the one before
    # it has ended.
    starts = sorted({(weekday, hour, minute) for slots in CATEGORY_SLOTS.values() for weekday, hour, minute in slots})
    minutes = [(weekday - 1) * 1440 + hour * 60 + minute for weekday, hour, minute in starts]
    for earlier, later in pairwise(minutes):
        assert timedelta(minutes=later - earlier) >= MATCH_LENGTH


def test_each_matchday_falls_in_its_own_week():
    weeks = [compute_matchday_datetime(39, 2026, matchday, 7, "U11").isocalendar()[1] for matchday in range(1, 23)]
    assert weeks == sorted(set(weeks), key=weeks.index)
    assert len(set(weeks)) == 22


def test_matchday_count_follows_from_the_team_count():
    # The API reports a pool's matchdays from its team count alone
    # (countMatchdays in apps/backend/common/utils/matchdays.util.ts): 2 × (n − 1)
    # for an even n, 2 × n for an odd one, 0 below two teams.
    for team_count in range(0, 21):
        rounds = build_round_robin_schedule(list(range(1, team_count + 1)))
        played = sum(1 for pairs in rounds if pairs)
        if team_count < 2:
            expected = 0
        elif team_count % 2 == 0:
            expected = 2 * (team_count - 1)
        else:
            expected = 2 * team_count
        assert played == expected, team_count
