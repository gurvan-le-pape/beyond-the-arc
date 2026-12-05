import math


def compute_divisions_and_pools(
    num_teams: int,
    max_teams_per_pool: int = 12,
    max_pools_per_division: int = 4,
) -> list[list[int]]:
    """
    Given a number of teams, compute how many divisions and pools are needed,
    and how many teams go in each pool.

    Returns:
        One list per division, holding each of its pools' team count; a
        division's pool count is its list's length.
    """
    if num_teams == 0:
        return []

    # Spread the teams evenly over every pool, never filling one pool to the
    # cap first: filling leaves the remainder in the last pool, and at 48k + 1
    # teams that is a pool of one, which has no opponent to play.
    num_pools = math.ceil(num_teams / max_teams_per_pool)
    smaller, larger_count = divmod(num_teams, num_pools)
    pool_sizes = [smaller + 1] * larger_count + [smaller] * (num_pools - larger_count)

    return [
        pool_sizes[start : start + max_pools_per_division]
        for start in range(0, num_pools, max_pools_per_division)
    ]
