"""The teams of a season: each club's players shared out, the best in the first team."""

import random
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace

from engine.season.players import Registration
from engine.shared.ages import category_of
from engine.shared.players import POSITIONS, level_of
from engine.shared.settings import LARGEST_TEAM, SHIRTS, SMALLEST_TEAM


@dataclass(frozen=True, slots=True)
class Group:
    """The players of a club who can be in the same team."""

    club_id: int
    gender: str
    category: str


@dataclass(frozen=True, slots=True)
class Team:
    group: Group
    # 1 for the club's first team in this category.
    number: int
    # By shirt number.
    players: dict[int, Registration]


def make_teams(
    registrations: Iterable[Registration], committee_of: Mapping[int, int], season: int
) -> tuple[list[Team], list[Registration]]:
    """The teams, and the players who are in none.

    A registration comes out with the club and the category the player ends up in. The order
    the registrations come in changes nothing.
    """
    chance = random.Random(f"teams of {season}")
    groups = _groups(registrations)
    without_team = _move_to_a_club_with_room(chance, groups, committee_of)
    teams = []
    for group, players in groups.items():
        for number, squad in enumerate(_share_out(players)[0], start=1):
            shirts = chance.sample(SHIRTS, len(squad))
            teams.append(Team(group, number, dict(zip(shirts, squad, strict=True))))
    return teams, without_team


def team_sizes(players: int) -> list[int]:
    """The teams that `players` of one group make, the first ones the fullest.

    Everybody is in one, except where teams of 8 to 12 cannot hold them all: 7 or fewer make
    none, and 13 to 15 leave one to three out.
    """
    teams = -(-players // LARGEST_TEAM)
    if players < teams * SMALLEST_TEAM:
        teams -= 1
    sizes = []
    for teams_after in reversed(range(teams)):
        sizes.append(min(LARGEST_TEAM, players - teams_after * SMALLEST_TEAM))
        players -= sizes[-1]
    return sizes


def _groups(registrations: Iterable[Registration]) -> dict[Group, list[Registration]]:
    groups = defaultdict(list)
    for registration in sorted(registrations, key=lambda r: r.player.id):
        category = _category_by_age(registration)
        groups[Group(registration.club_id, registration.player.gender, category)].append(registration)
    # The men of 18 to 20 play with the seniors where they are too few for a team.
    for group in [group for group in groups if group.category == "U21"]:
        if not team_sizes(len(groups[group])):
            groups[replace(group, category="Seniors")] += groups.pop(group)
    return {
        group: [replace(r, category=group.category) for r in players]
        for group, players in groups.items()
    }


def _category_by_age(registration: Registration) -> str:
    player = registration.player
    return category_of(player.birth_date.year, player.gender, registration.season)


def _best_first(players: Iterable[Registration]) -> list[Registration]:
    return sorted(players, key=lambda r: level_of(r.player.id), reverse=True)


def _share_out(players: list[Registration]) -> tuple[list[list[Registration]], list[Registration]]:
    """The squads of one group, and the players left over."""
    squads = []
    left = _best_first(players)
    sizes = team_sizes(len(left))
    for teams_after, size in zip(reversed(range(len(sizes))), sizes, strict=True):
        squad = _squad(left, size, teams_after)
        squads.append(squad)
        chosen = {r.player.id for r in squad}
        left = [r for r in left if r.player.id not in chosen]
    return squads, left


def _squad(left: list[Registration], size: int, teams_after: int) -> list[Registration]:
    """The best of each position, one or two as the team is small or large, then the best of the
    others. One player of each position is kept for each team after, if the squad has its own."""
    squad = {}
    held = Counter()
    remaining = Counter(registration.player.position for registration in left)
    for most in (size // len(POSITIONS), size):
        for registration in left:
            player = registration.player
            position = player.position
            if len(squad) == size or player.id in squad or held[position] >= most:
                continue
            if held[position] == 0 or remaining[position] > teams_after:
                squad[player.id] = registration
                held[position] += 1
                remaining[position] -= 1
    return list(squad.values())


def _move_to_a_club_with_room(
    chance: random.Random,
    groups: dict[Group, list[Registration]],
    committee_of: Mapping[int, int],
) -> list[Registration]:
    """Take the players left over out of their group, and into one of their department whose
    teams have room. Those who find none are returned."""
    names = {(group.club_id, r.player.name) for group, players in groups.items() for r in players}
    left_over = []
    for group, players in groups.items():
        squads, left = _share_out(players)
        groups[group] = [registration for squad in squads for registration in squad]
        left_over += left

    rooms = _Rooms(chance, groups, names, committee_of)
    without_team = []
    # The best choose first.
    for registration in _best_first(left_over):
        group = rooms.find(registration)
        if group is None:
            without_team.append(registration)
        else:
            rooms.fill(group, registration)
    return without_team


class _Rooms:
    """What is free in the teams of each department, once every club has seated its own."""

    def __init__(
        self,
        chance: random.Random,
        groups: dict[Group, list[Registration]],
        names: set[tuple[int, str]],
        committee_of: Mapping[int, int],
    ) -> None:
        self._groups = groups
        # Of everybody in a club, with a team or not.
        self._names = names
        self._committee_of = committee_of
        self._free = {}
        self._positions = {g: Counter(r.player.position for r in players) for g, players in groups.items()}
        self._of_department = defaultdict(list)
        for group, players in groups.items():
            self._free[group] = len(team_sizes(len(players))) * LARGEST_TEAM - len(players)
            self._of_department[self._department(group.club_id, group.gender, group.category)].append(group)
        for choices in self._of_department.values():
            # Between two clubs equally short of a position, no club's number is favoured.
            chance.shuffle(choices)

    def find(self, registration: Registration) -> Group | None:
        """The group that is shortest of the player's position."""
        player = registration.player
        by_age = _category_by_age(registration)
        for category in (by_age, "Seniors") if by_age == "U21" else (by_age,):
            choices = [
                group
                for group in self._of_department[
                    self._department(registration.club_id, player.gender, category)
                ]
                if self._free[group]
                and (category == by_age or not self._has_u21_team(group))
                # Nobody shares a name in a club.
                and (group.club_id, player.name) not in self._names
            ]
            if choices:
                return min(choices, key=lambda group: self._share_of(player.position, group))
        return None

    def fill(self, group: Group, registration: Registration) -> None:
        moved = replace(registration, club_id=group.club_id, category=group.category)
        self._groups[group].append(moved)
        self._positions[group][moved.player.position] += 1
        self._names.remove((registration.club_id, moved.player.name))
        self._names.add((group.club_id, moved.player.name))
        self._free[group] -= 1

    def _department(self, club_id: int, gender: str, category: str) -> tuple[int, str, str]:
        return self._committee_of[club_id], gender, category

    def _has_u21_team(self, group: Group) -> bool:
        return replace(group, category="U21") in self._groups

    def _share_of(self, position: str, group: Group) -> float:
        return self._positions[group][position] / len(self._groups[group])
