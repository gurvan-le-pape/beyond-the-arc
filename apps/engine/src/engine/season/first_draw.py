"""Where the teams of the first season start, since no season before says it: the strongest
at the national level, the others by a draw."""

import math
import random
from collections import defaultdict
from collections.abc import Iterable, Mapping
from statistics import fmean

from engine.season.championships import Ladder
from engine.season.pools import Division, Entry, draw, pyramid
from engine.season.teams import Team
from engine.season.whole_season import entries_of
from engine.shared.players import level_of
from engine.shared.settings import (
    NATIONAL_POOL_SIZE,
    NATIONAL_POOLS,
    REGIONAL_SHARE,
    SMALLEST_POOL,
)


def first_ladders(
    teams: Iterable[Team],
    committee_of: Mapping[int, int],
    league_of: Mapping[int, int],
    season: int,
    *,
    national: bool = True,
) -> tuple[list[Ladder], list[tuple[str, str, Entry]]]:
    """Where each team starts, and those that no championship can take.

    `national` is false for a few committees, too few for the national championships. The
    order the teams come in changes nothing.
    """
    teams = list(teams)
    ladders, left_out = [], []
    for (category, gender), of_group in sorted(entries_of(teams).items()):
        chance = random.Random(f"championships of {season}, {category} {gender}")
        ladder = Ladder(category, gender)
        if national and category == "Seniors":
            level = {
                Entry(team.group.club_id, team.number): _level(team)
                for team in teams
                if (team.group.category, team.group.gender, team.number) == (category, gender, 1)
            }
            ladder.national, of_group = _place_national(chance, of_group, level)
        homeless = _place_at_home(chance, ladder, of_group, committee_of, league_of)
        left_out += [(category, gender, entry) for entry in homeless]
        ladders.append(ladder)
    return ladders, left_out


def _level(team: Team) -> float:
    """That of its players, on average."""
    return fmean(level_of(r.player.id) for r in team.players.values())


def _place_national(
    chance: random.Random, entries: list[Entry], level: Mapping[Entry, float]
) -> tuple[list[Division], list[Entry]]:
    """The strongest first teams in National 1, the next in National 2, and the teams that are
    in neither. `level` is that of every first team."""
    # Shuffled first: between two as strong, neither number is favoured.
    first_teams = chance.sample(sorted(level), len(level))
    first_teams.sort(key=level.__getitem__, reverse=True)
    sizes = [pools * NATIONAL_POOL_SIZE for pools in NATIONAL_POOLS]
    if len(first_teams) < sum(sizes):
        raise ValueError(
            f"{len(first_teams)} first teams for {sum(sizes)} national places."
            " For a few committees, leave them aside: --without-national."
        )
    strongest = first_teams[: sum(sizes)]
    divisions, start = [], 0
    for pools, size in zip(NATIONAL_POOLS, sizes, strict=True):
        divisions.append(draw(chance, strongest[start : start + size], pools))
        start += size
    return divisions, sorted(set(entries) - set(strongest))


def _place_at_home(
    chance: random.Random,
    ladder: Ladder,
    entries: list[Entry],
    committee_of: Mapping[int, int],
    league_of: Mapping[int, int],
) -> list[Entry]:
    """Fill the regions and the departments of a ladder. Those with neither are returned."""
    homes = defaultdict(lambda: defaultdict(list))
    for entry in sorted(entries):
        committee = committee_of[entry.club_id]
        homes[league_of[committee]][committee].append(entry)
    homeless = []
    for league, home in sorted(homes.items()):
        region = _leave_for_the_region(chance, home)
        if len(region) >= SMALLEST_POOL:
            ladder.regional[league] = pyramid(chance, _first_teams_first(chance, region))
        else:
            homeless += region
        for committee, stayed in home.items():
            ladder.departmental[committee] = pyramid(chance, _first_teams_first(chance, stayed))
    return homeless


def _leave_for_the_region(chance: random.Random, home: dict[int, list[Entry]]) -> list[Entry]:
    """Take out of `home`, the teams of each department, those that play in the region.

    One in five, first teams only, as long as eight stay; and every team of a department with
    fewer than eight.
    """
    region = []
    for committee in [c for c, entries in home.items() if len(entries) < SMALLEST_POOL]:
        region += home.pop(committee)
    must_play_here = bool(region)
    volunteers = []
    for entries in home.values():
        first_teams = [entry for entry in entries if entry.number == 1]
        chance.shuffle(first_teams)
        first_teams = first_teams[: len(entries) - SMALLEST_POOL]
        share = math.ceil(REGIONAL_SHARE * len(entries))
        region += first_teams[:share]
        volunteers += first_teams[share:]
    if len(region) < SMALLEST_POOL and not must_play_here:
        # Nobody needs this region: its teams stay in their departments.
        return []
    if len(region) < SMALLEST_POOL:
        chance.shuffle(volunteers)
        region += volunteers[: SMALLEST_POOL - len(region)]
    if len(region) < SMALLEST_POOL and home:
        # The smallest department joins whole, or those without one would not play.
        # Between two as small, neither number is favoured.
        committees = chance.sample(list(home), len(home))
        region += home.pop(min(committees, key=lambda committee: len(home[committee])))
    gone = set(region)
    for committee, entries in home.items():
        home[committee] = [entry for entry in entries if entry not in gone]
    return sorted(gone)


def _first_teams_first(chance: random.Random, entries: list[Entry]) -> list[Entry]:
    shuffled = chance.sample(entries, len(entries))
    return sorted(shuffled, key=lambda entry: entry.number)
