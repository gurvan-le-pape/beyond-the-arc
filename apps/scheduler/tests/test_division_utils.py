"""A committee's entries are split into pools that can each play a round-robin:
every pool holds 2 to 12 teams, a division holds at most 4 pools, and every
entry lands in exactly one pool."""

from utils.division_utils import compute_divisions_and_pools


def test_every_entry_count_gives_playable_pools():
    for num_teams in range(2, 2001):
        divisions = compute_divisions_and_pools(num_teams)
        pools = [size for division in divisions for size in division]

        assert sum(pools) == num_teams, num_teams
        assert min(pools) >= 2, (num_teams, divisions)
        assert max(pools) <= 12, (num_teams, divisions)
        assert all(1 <= len(division) <= 4 for division in divisions), (num_teams, divisions)


def test_one_more_than_four_full_pools_spreads_the_extra_team():
    # Filling four pools to 12 would leave the 49th team alone in a pool, with no match to play.
    assert compute_divisions_and_pools(49) == [[10, 10, 10, 10], [9]]


def test_no_entries_gives_no_division():
    assert compute_divisions_and_pools(0) == []
