"""
Schedule computation for a basketball season.

At the start of a season, every pool plays a round-robin schedule (home + away legs).
All matches for a given matchday fall on the same weekend, at its category's slot.
"""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

PARIS = ZoneInfo("Europe/Paris")
UTC = ZoneInfo("UTC")

# Each category's tip-off, local Paris time, as (ISO weekday, hour, minute):
# 6 = Saturday, 7 = Sunday. Youth on Saturday afternoon and Sunday morning,
# seniors on Saturday evening and Sunday afternoon, as French amateur clubs play.
# Slots are at least two hours apart and a match lasts under 1h45, so the live
# engine never plays two categories at once: about 4,000 matches at most, under
# the 4,600 it was load-tested with (docs/data-pipeline.md).
CATEGORY_SLOTS: dict[str, list[tuple[int, int, int]]] = {
    "U11": [(6, 13, 30)],
    "U13": [(6, 15, 30)],
    "U15": [(6, 17, 30)],
    "U18": [(7, 10, 30)],
    "U21": [(7, 13, 30)],
    # Half the pools on each day, by pool: a pool always plays at the same time.
    "Seniors": [(6, 20, 30), (7, 15, 30)],
}


def compute_matchday_datetime(
    season_start_week: int,
    season_start_year: int,
    matchday: int,
    pool_id: int,
    category: str,
) -> datetime:
    """The tip-off (UTC) of a pool's matchday: its category's slot, in the matchday's week."""
    monday = date.fromisocalendar(season_start_year, season_start_week, 1) + timedelta(weeks=matchday - 1)
    slots = CATEGORY_SLOTS[category]
    weekday, hour, minute = slots[pool_id % len(slots)]
    day = monday + timedelta(days=weekday - 1)
    return datetime.combine(day, time(hour, minute), tzinfo=PARIS).astimezone(UTC)


def build_round_robin_schedule(teams: list[int]) -> list[list[tuple[int, int]]]:
    """
    Generate a full round-robin schedule (home + return legs) for a list of team IDs.
    Returns a list of rounds, each round being a list of (home_team_id, away_team_id) pairs.
    """
    if len(teams) % 2 != 0:
        teams = teams + [None]  # bye

    n = len(teams)
    half = n // 2
    rotation = list(teams)
    rounds = []

    for _ in range(n - 1):
        pairs = [
            (rotation[i], rotation[n - i - 1])
            for i in range(half)
            if rotation[i] is not None and rotation[n - i - 1] is not None
        ]
        rounds.append(pairs)
        # Rotate all except the first element
        rotation = [rotation[0]] + [rotation[-1]] + rotation[1:-1]

    # Add return leg (swap home/away)
    return_leg = [[(away, home) for home, away in rnd] for rnd in rounds]
    return rounds + return_leg
