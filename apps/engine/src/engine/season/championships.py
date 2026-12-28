"""The championships of a season, and how many teams go up and down from each."""

from collections import defaultdict
from collections.abc import Mapping
from dataclasses import dataclass, field
from itertools import pairwise

from engine.season.pools import Division
from engine.shared.settings import (
    CHAMPIONS_PER_REGIONAL_POOL,
    NATIONAL_EXCHANGE,
    PLACES_PER_UPPER_POOL,
)


@dataclass(slots=True)
class Ladder:
    """Every division of one category and gender, the highest first."""

    category: str
    gender: str
    national: list[Division] = field(default_factory=list)
    # By league, then by committee. One without a championship is not there.
    regional: dict[int, list[Division]] = field(default_factory=dict)
    departmental: dict[int, list[Division]] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Places:
    """In each pool, the places that surely go up or down, then those that pools share: for
    the next team of `rivals` pools."""

    sure: int = 0
    shared: int = 0
    rivals: int = 0


@dataclass(frozen=True, slots=True)
class Championship:
    category: str
    gender: str
    # Its organiser, or neither: then it is national.
    league_id: int | None
    committee_id: int | None
    # 1 is the highest of its organiser.
    division: int
    pools: Division
    up: Places
    down: Places


def championships_of(
    ladder: Ladder, committee_of: Mapping[int, int], league_of: Mapping[int, int]
) -> list[Championship]:
    """What is written of a ladder, with the places up and down that each table announces.

    A club in a championship of another league or committee is refused.
    """
    tops = defaultdict(list)
    for committee, divisions in ladder.departmental.items():
        tops[league_of[committee]] += divisions[0]
    champions = sum(len(divisions[0]) for divisions in ladder.regional.values())
    to_national = NATIONAL_EXCHANGE if ladder.national and champions else 0

    made = _of_organiser(ladder, None, None, ladder.national, below=(to_national, champions))
    for league, divisions in ladder.regional.items():
        below = len(tops[league])
        # Every departmental champion goes up, unless the pools above have too few places.
        exchange = min(below, CHAMPIONS_PER_REGIONAL_POOL * len(divisions[-1]))
        above = (to_national, champions)
        made += _of_organiser(ladder, league, None, divisions, above=above, below=(exchange, below))
    for committee, divisions in ladder.departmental.items():
        league = league_of[committee]
        rivals, above = len(tops[league]), ladder.regional.get(league)
        exchange = min(rivals, CHAMPIONS_PER_REGIONAL_POOL * len(above[-1])) if above else 0
        made += _of_organiser(ladder, None, committee, divisions, above=(exchange, rivals))
    for championship in made:
        _refuse_a_club_from_elsewhere(championship, committee_of, league_of)
    return made


def _of_organiser(
    ladder: Ladder,
    league: int | None,
    committee: int | None,
    divisions: list[Division],
    *,
    above: tuple[int, int] = (0, 0),
    below: tuple[int, int] = (0, 0),
) -> list[Championship]:
    """`above` and `below`: the places exchanged with the next organiser, and the pools that
    share those up."""
    # Up from each division, then down from each.
    ups, downs = [_shared_out(*above)], []
    for upper, lower in pairwise(map(len, divisions)):
        # The winner of each pool goes up and the last goes down: the larger number of pools
        # decides, up to a limit for each pool above.
        exchange = min(max(upper, lower), PLACES_PER_UPPER_POOL * upper)
        ups.append(_shared_out(exchange, lower))
        downs.append(_shared_out(exchange, upper))
    if divisions:
        downs.append(_shared_out(below[0], len(divisions[-1])))
    return [
        Championship(ladder.category, ladder.gender, league, committee, number, pools, up, down)
        for number, (pools, up, down) in enumerate(zip(divisions, ups, downs, strict=False), start=1)
    ]


def _shared_out(places: int, pools: int) -> Places:
    if not pools:
        return Places()
    sure, shared = divmod(places, pools)
    return Places(sure, shared, pools if shared else 0)


def _refuse_a_club_from_elsewhere(
    championship: Championship, committee_of: Mapping[int, int], league_of: Mapping[int, int]
) -> None:
    for pool in championship.pools:
        for club_id, _ in pool:
            committee = committee_of[club_id]
            if (
                championship.committee_id not in (None, committee)
                or championship.league_id not in (None, league_of[committee])
            ):
                raise ValueError(
                    f"Club {club_id}, of committee {committee}, is not of the organiser of"
                    f" {championship.category} {championship.gender}, league"
                    f" {championship.league_id}, committee {championship.committee_id}."
                )
