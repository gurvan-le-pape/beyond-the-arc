"""Who plays next season: some stop, the others are a year older, and as many start."""

import heapq
import random
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field, replace
from itertools import count

from engine.season.players import AGES, Registration, grown, new_player
from engine.season.teams import team_sizes
from engine.shared.ages import category_of
from engine.shared.settings import STOPPING_SHARE


@dataclass(slots=True)
class _Members:
    """The players of one gender and age group in a club, as they are counted."""

    players: int = 0
    positions: Counter = field(default_factory=Counter)


def next_registrations(
    registrations: Iterable[Registration],
    teams_before: Mapping[tuple[int, str, str], int],
    committee_of: Mapping[int, int],
    last_player_id: int,
) -> tuple[list[Registration], int]:
    """Those who stay, at the club they were at, then those who start, and how many stopped.

    `teams_before` is how many teams each club had, by gender and category. The order the
    registrations come in changes nothing.
    """
    before = sorted(registrations, key=lambda r: r.player.id)
    season = before[0].season + 1
    chance = random.Random(f"players of {season}")
    staying = [_a_year_older(r) for r in before if chance.random() >= STOPPING_SHARE]
    joining = _Joining(chance, staying, teams_before, committee_of, last_player_id, season)
    joining.join(_places_left(before, staying, committee_of), Counter(r.club_id for r in before))
    return staying + joining.registrations, len(before) - len(staying)


def age_group(birth_year: int, season: int) -> str:
    """Where "U21" is everybody of 18 to 20, women too, whoever they play with."""
    return category_of(birth_year, "male", season)


def _a_year_older(registration: Registration) -> Registration:
    player, season = registration.player, registration.season + 1
    year = player.birth_date.year
    before, after = (category_of(year, player.gender, s) for s in (season - 1, season))
    height = grown(registration.height_cm, player.gender, before, after)
    return replace(registration, season=season, category=after, height_cm=height)


def _places_left(
    before: list[Registration], staying: list[Registration], committee_of: Mapping[int, int]
) -> dict[tuple[int, str], dict[str, int]]:
    """How many start in each age group, for each department and gender: as many as stopped,
    shared out like the players each group has lost since last season."""
    lost = defaultdict(Counter)
    for registrations, one in ((before, 1), (staying, -1)):
        for r in registrations:
            department = committee_of[r.club_id], r.player.gender
            lost[department][age_group(r.player.birth_date.year, r.season)] += one
    return {
        department: _shared_out(sum(of_group.values()), {g: max(0, of_group[g]) for g in AGES})
        for department, of_group in sorted(lost.items())
    }


def _shared_out(total: int, weights: dict[str, int]) -> dict[str, int]:
    """`total` in whole parts that follow the weights."""
    whole = sum(weights.values())
    if not total:
        return dict.fromkeys(weights, 0)
    parts = {group: total * weight // whole for group, weight in weights.items()}
    # What is left goes where the most was cut off.
    by_rest = sorted(weights, key=lambda group: -(total * weights[group] % whole))
    for group in by_rest[: total - sum(parts.values())]:
        parts[group] += 1
    return parts


class _Joining:
    def __init__(
        self,
        chance: random.Random,
        staying: list[Registration],
        teams_before: Mapping[tuple[int, str, str], int],
        committee_of: Mapping[int, int],
        last_player_id: int,
        season: int,
    ) -> None:
        self.registrations = []
        self._chance = chance
        self._season = season
        self._teams_before = teams_before
        self._ids = count(last_player_id + 1)
        self._clubs_of = defaultdict(list)
        for club_id, committee in sorted(committee_of.items()):
            self._clubs_of[committee].append(club_id)
        self._names = defaultdict(set)
        self._members = defaultdict(_Members)
        for r in staying:
            self._names[r.club_id].add(r.player.name)
            group = age_group(r.player.birth_date.year, season)
            members = self._members[r.club_id, r.player.gender, group]
            members.players += 1
            members.positions[r.player.position] += 1

    def join(self, places: dict[tuple[int, str], dict[str, int]], sizes: Counter) -> None:
        """First where they keep a team of last season, then by chance, the larger clubs more
        often: `sizes` is the players each had."""
        for (committee, gender), of_group in places.items():
            clubs = self._clubs_of[committee]
            weights = [sizes[club_id] or 1 for club_id in clubs]
            # U21 before Seniors, who take the men of 18 to 20 of a club without a U21 team.
            for group, newcomers in of_group.items():
                newcomers -= self._keep_teams(clubs, gender, group, newcomers)
                for club_id in self._chance.choices(clubs, weights, k=newcomers):
                    self._add(club_id, gender, group)

    def _keep_teams(self, clubs: list[int], gender: str, group: str, newcomers: int) -> int:
        """Where one player is enough, then two, and so on. How many joined."""
        # Between two clubs that lack as many, no club's number is favoured.
        drawn = self._chance.sample(clubs, len(clubs))
        lacking = [
            (lacks, place, club_id)
            for place, club_id in enumerate(drawn)
            if (lacks := self._lacks(club_id, gender, group))
        ]
        heapq.heapify(lacking)
        joined = 0
        while lacking and lacking[0][0] <= newcomers - joined:
            lacks, place, club_id = heapq.heappop(lacking)
            for _ in range(lacks):
                self._add(club_id, gender, group)
            joined += lacks
            if more := self._lacks(club_id, gender, group):
                heapq.heappush(lacking, (more, place, club_id))
        return joined

    def _lacks(self, club_id: int, gender: str, group: str) -> int:
        """The fewest players of the age group that give the club back a team it had, 0 if it
        lacks none."""
        # Those of 18 to 20 can keep a team of seniors too.
        lacks = [self._short(club_id, gender, group)]
        if group == "U21":
            seniors = self._short(club_id, gender, "Seniors")
            young = self._members[club_id, gender, "U21"].players
            # Unless there are then enough of them to leave the seniors.
            if gender == "female" or not team_sizes(young + seniors):
                lacks.append(seniors)
        return min(filter(None, lacks), default=0)

    def _short(self, club_id: int, gender: str, category: str) -> int:
        players = sum(self._members[key].players for key in self._who_play(club_id, gender, category))
        teams = len(team_sizes(players))
        if teams >= self._teams_before.get((club_id, gender, category), 0):
            return 0
        return next(n for n in count(1) if len(team_sizes(players + n)) > teams)

    def _who_play(self, club_id: int, gender: str, category: str) -> list[tuple[int, str, str]]:
        """The age groups of the club that make its teams of the category."""
        young = club_id, gender, "U21"
        if category != "Seniors":
            return [(club_id, gender, category)]
        if gender == "male" and team_sizes(self._members[young].players):
            return [(club_id, gender, "Seniors")]
        return [young, (club_id, gender, "Seniors")]

    def _add(self, club_id: int, gender: str, group: str) -> None:
        category = group
        if group == "U21":
            players = self._members[club_id, gender, group].players + 1
            category = "U21" if gender == "male" and team_sizes(players) else "Seniors"
        together = Counter()
        for key in self._who_play(club_id, gender, category):
            together += self._members[key].positions
        registration = new_player(
            self._chance, next(self._ids), club_id, gender, group, self._season, together,
            self._names[club_id],
        )
        members = self._members[club_id, gender, group]
        members.players += 1
        members.positions[registration.player.position] += 1
        self.registrations.append(registration)
