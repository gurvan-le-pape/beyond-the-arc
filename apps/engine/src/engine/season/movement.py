"""Who plays where next season, in one category and gender: the final tables first, then what
is needed for every division to hold."""

import random
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field

from engine.season.championships import Championship, Ladder, Places
from engine.season.last_season import PastPool
from engine.season.pools import Division, Entry, draw, pyramid
from engine.season.tables import Tables
from engine.season.whole_season import Clubs
from engine.shared.settings import LARGEST_POOL, NATIONAL_POOL_SIZE, SMALLEST_POOL

NATIONAL, REGIONAL, DEPARTMENTAL = range(3)

# A level, then the division in it, from 1. The smaller is the higher.
type Height = tuple[int, int]
NOWHERE = (DEPARTMENTAL + 1, 0)

# How a team came into a division. When two are cut again, the first of these are the first in
# the higher: whoever earned the place keeps it.
WENT_UP, CAME_DOWN, STAYED, KEPT, FILLED = range(5)
# Added for the lower of the two: all its teams come after.
BELOW = 5


@dataclass(slots=True)
class PastDivision:
    # Each pool in its final order.
    pools: list[list[Entry]]
    up: Places
    down: Places


@dataclass(slots=True)
class _NextDivision:
    pools: int
    # And how each came.
    members: dict[Entry, int] = field(default_factory=dict)


@dataclass(slots=True)
class Moved:
    ladder: Ladder
    # Teams that no championship can take.
    left_out: list[Entry]
    # Why a team is not where its place said, for each of those.
    reasons: dict[Entry, str]


def move(
    chance: random.Random,
    category: str,
    gender: str,
    championships: Iterable[tuple[Championship, list[PastPool]]],
    tables: Tables,
    entries: Iterable[Entry],
    clubs: Clubs,
) -> Moved:
    """`entries`: the teams the clubs can make next season, old and new."""
    return _Movement(chance, championships, tables, entries, clubs).run(Ladder(category, gender))


class _Movement:
    """From the highest division down: what a team above does is known before those below."""

    def __init__(
        self,
        chance: random.Random,
        championships: Iterable[tuple[Championship, list[PastPool]]],
        tables: Tables,
        entries: Iterable[Entry],
        clubs: Clubs,
    ) -> None:
        self._chance = chance
        self._tables = tables
        self._entries = set(entries)
        self._clubs = clubs
        # By level and organiser, the highest division first.
        self._before: dict[tuple[int, int | None], list[PastDivision]] = defaultdict(list)
        self._old: dict[Entry, Height] = {}
        for championship, pools in championships:
            self._read(championship, pools)
        self._now: dict[Entry, Height] = {}
        # What stopped a team, where its new place does not tell.
        self._behind_its_club = set()
        self._sent_back = set()
        self._taken_over = set()
        self._entries_of = defaultdict(list)
        for entry in sorted(self._entries):
            self._entries_of[clubs.committee_of[entry.club_id]].append(entry)
        self._committees_of = defaultdict(list)
        for committee in sorted(self._entries_of):
            self._committees_of[clubs.league_of[committee]].append(committee)

    def run(self, ladder: Ladder) -> Moved:
        if self._before[NATIONAL, None]:
            ladder.national = self._national()
        left_out = []
        for league, committees in sorted(self._committees_of.items()):
            region, homeless = self._region(league, committees)
            left_out += homeless
            if region:
                ladder.regional[league] = region
        for committee in sorted(self._entries_of):
            if self._waiting([committee]):
                ladder.departmental[committee] = self._department(committee)
        return Moved(ladder, left_out, self._reasons(ladder))

    def _read(self, championship: Championship, pools: list[PastPool]) -> None:
        level, organiser = NATIONAL, None
        if championship.committee_id is not None:
            level, organiser = DEPARTMENTAL, championship.committee_id
        elif championship.league_id is not None:
            level, organiser = REGIONAL, championship.league_id
        orders = [self._tables.order(pool) for pool in pools]
        self._before[level, organiser].append(PastDivision(orders, championship.up, championship.down))
        for order in orders:
            self._old |= dict.fromkeys(order, (level, championship.division))

    # The three levels.

    def _national(self) -> list[Division]:
        before = self._before[NATIONAL, None]
        champions = [
            divisions[0] for (level, _), divisions in self._before.items()
            if level == REGIONAL and divisions
        ]
        made = []
        for number, division in enumerate(before, start=1):
            below = [before[number]] if number < len(before) else champions
            following = self._follow(
                (NATIONAL, number), division, below, sorted(self._entries),
                sizes=(NATIONAL_POOL_SIZE, NATIONAL_POOL_SIZE),
            )
            places = NATIONAL_POOL_SIZE * following.pools
            if len(following.members) != places:
                raise ValueError(
                    f"National {number} has {len(following.members)} teams for {places} places."
                )
            made.append(draw(self._chance, list(following.members), following.pools))
        return made

    def _region(self, league: int, committees: list[int]) -> tuple[list[Division], list[Entry]]:
        """Its divisions, and the teams of a region that eight cannot be found for."""
        before = self._before[REGIONAL, league]
        champions = [
            self._before[DEPARTMENTAL, committee][0]
            for committee in committees if self._before[DEPARTMENTAL, committee]
        ]
        made = []
        for number, division in enumerate(before, start=1):
            below = [before[number]] if number < len(before) else champions
            entries = [entry for committee in committees for entry in self._entries_of[committee]]
            # The last division also takes the departments that are too small.
            departments = committees if number == len(before) else []
            made.append(self._follow((REGIONAL, number), division, below, entries, departments))
        last = made.pop() if made else _NextDivision(1)
        height = (REGIONAL, len(made) + 1)
        self._take_over(height, last, committees)
        while made and min(len(division.members) for division in (*made, last)) < SMALLEST_POOL:
            height = (REGIONAL, len(made))
            last = self._joined(height, made.pop(), last)
            self._take_over(height, last, committees)
        if last.members and not made and not self._gather(height, last, committees, champions):
            for entry in last.members:
                del self._now[entry]
            self._entries -= set(last.members)
            return [], sorted(last.members)
        return self._cut(REGIONAL, made, last.members), []

    def _gather(
        self,
        height: Height,
        only: _NextDivision,
        committees: list[int],
        champions: list[PastDivision],
    ) -> bool:
        """Others for those who must play in the region's only division, until they are eight: the
        best of the departments, or else the smallest of them, whole. False if there is nobody."""
        while (missing := SMALLEST_POOL - len(only.members)) > 0:
            if not self._fill(height, only, champions, missing):
                others = [c for c in committees if self._waiting([c])]
                if not others:
                    return False
                smallest = min(
                    self._chance.sample(others, len(others)), key=lambda c: len(self._waiting([c]))
                )
                self._join(height, only, smallest)
            self._take_over(height, only, committees)
        return True

    def _department(self, committee: int) -> list[Division]:
        before = self._before[DEPARTMENTAL, committee]
        made = [
            self._follow((DEPARTMENTAL, number), division, [below], self._entries_of[committee])
            for number, (division, below) in enumerate(zip(before, before[1:], strict=False), start=1)
        ]
        # The last division takes everybody else, the new teams too.
        return self._cut(DEPARTMENTAL, made, dict.fromkeys(self._waiting([committee]), STAYED))

    # One division.

    def _follow(
        self,
        height: Height,
        division: PastDivision,
        below: list[PastDivision],
        entries: list[Entry],
        departments: list[int] | None = None,
        *,
        sizes: tuple[int, int] = (SMALLEST_POOL, LARGEST_POOL),
    ) -> _NextDivision:
        """What the tables say of a division, then what is needed for its pools to hold."""
        following = _NextDivision(len(division.pools))
        due_down = self._due_down(division)
        waiting = [entry for entry in entries if entry not in self._now]
        for entry in sorted(waiting, key=lambda entry: entry.number):
            old = self._old.get(entry, NOWHERE)
            if old > height or entry in due_down:
                continue
            if self._is_free(entry, height):
                self._place(following, height, entry, STAYED if old == height else CAME_DOWN)
        self._promote(height, following, below)

        smallest, largest = sizes
        self._make_room(following, largest * following.pools)
        self._take_over(height, following, departments or [])
        missing = smallest * following.pools - len(following.members)
        if missing > 0:
            # One of them may have gone up already, where a place was free.
            due = [
                entry for entry in due_down
                if entry in self._entries and entry not in self._now and self._is_free(entry, height)
            ]
            # The last to go down is the first to stay.
            kept = self._tables.worst_first(due)[::-1][:missing]
            self._tables.chosen(kept, set(due) - set(kept))
            for entry in kept:
                self._place(following, height, entry, KEPT)
            self._fill(height, following, below, missing - len(kept))
        return following

    def _due_down(self, division: PastDivision) -> set[Entry]:
        """By the tables alone: a team that is no more leaves its place down to nobody."""
        sure, shared = division.down.sure, division.down.shared
        due, next_ones = set(), []
        for pool in division.pools:
            from_last = pool[::-1]
            due.update(from_last[:sure])
            next_ones += from_last[sure : sure + 1]
        if shared:
            due.update(self._tables.worst_first(next_ones)[:shared])
        for pool in division.pools:
            self._tables.chosen(due.intersection(pool), set(pool) - due)
        return due

    def _promote(self, height: Height, following: _NextDivision, below: list[PastDivision]) -> None:
        """The places won. A team that cannot go up leaves its place to the next of its pool."""
        pools = [(pool, division.up) for division in below for pool in division.pools]
        if not pools:
            return
        chosen, next_ones, places = [], [], 0
        for pool, up in pools:
            able = self._able(height, pool)
            chosen += able[: up.sure]
            next_ones += able[up.sure : up.sure + 1]
            places += up.sure
        # The same for all: these pools share them.
        places += pools[0][1].shared
        chosen += self._tables.best_first(next_ones)[: places - len(chosen)]
        self._send_up(height, following, below, chosen, WENT_UP)

    def _fill(
        self, height: Height, following: _NextDivision, below: list[PastDivision], missing: int
    ) -> bool:
        """More teams from below, the best first. False if there is none."""
        able = [e for division in below for pool in division.pools for e in self._able(height, pool)]
        chosen = self._tables.best_first(able)[:missing]
        self._send_up(height, following, below, chosen, FILLED)
        return bool(chosen)

    def _send_up(
        self,
        height: Height,
        following: _NextDivision,
        below: list[PastDivision],
        chosen: list[Entry],
        how: int,
    ) -> None:
        for division in below:
            for pool in division.pools:
                able = self._able(height, pool)
                self._tables.chosen([e for e in able if e in chosen], [e for e in able if e not in chosen])
        for entry in chosen:
            self._place(following, height, entry, how)

    def _able(self, height: Height, pool: list[Entry]) -> list[Entry]:
        """Those of a pool below who can go up there, in its order."""
        waiting = [entry for entry in pool if entry in self._entries and entry not in self._now]
        able = [entry for entry in waiting if self._is_free(entry, height)]
        self._behind_its_club.update(set(waiting) - set(able))
        return able

    def _make_room(self, following: _NextDivision, places: int) -> None:
        """The last of those who stayed go down, if too many came."""
        stayed = [entry for entry, how in following.members.items() if how == STAYED]
        excess = len(following.members) - places
        if excess <= 0:
            return
        leaving = self._tables.worst_first(stayed)[:excess]
        self._tables.chosen(leaving, set(stayed) - set(leaving))
        for entry in leaving:
            del following.members[entry], self._now[entry]

    def _place(self, following: _NextDivision, height: Height, entry: Entry, how: int) -> None:
        following.members[entry] = how
        self._now[entry] = height

    def _is_free(self, entry: Entry, height: Height) -> bool:
        """Whether its club's team before it plays higher. Only a first team can be national."""
        if entry.number == 1:
            return True
        before = entry._replace(number=entry.number - 1)
        return height[0] != NATIONAL and self._now.get(before, NOWHERE) < height

    def _waiting(self, committees: Iterable[int]) -> list[Entry]:
        return [e for c in committees for e in self._entries_of[c] if e not in self._now and e in self._entries]

    # A department that is too small, and the divisions cut again.

    def _take_over(self, height: Height, last: _NextDivision, committees: list[int]) -> None:
        """Every department left with fewer than eight teams plays in its region, whole."""
        for committee in committees:
            if 0 < len(self._waiting([committee])) < SMALLEST_POOL:
                self._join(height, last, committee)

    def _joined(self, height: Height, above: _NextDivision, below: _NextDivision) -> _NextDivision:
        """The two last divisions of a region as one. A second team that meets its first there
        goes back to its department, which takes it if it has a championship."""
        both = _NextDivision(above.pools, above.members | {e: how + BELOW for e, how in below.members.items()})
        for entry in below.members:
            self._now[entry] = height
        for entry in sorted(both.members, key=lambda entry: entry.number):
            if not self._is_free(entry, height):
                del both.members[entry], self._now[entry]
                self._sent_back.add(entry)
        return both

    def _join(self, height: Height, last: _NextDivision, committee: int) -> None:
        for entry in self._waiting([committee]):
            self._place(last, height, entry, STAYED)
            self._taken_over.add(entry)

    def _cut(self, level: int, made: list[_NextDivision], rest: dict[Entry, int]) -> list[Division]:
        """The pools of every division. `rest`, the last one, is cut in several if it is large.
        One under eight is joined with those below it, and the last with those above."""
        whole = next(
            (n for n, division in enumerate(made) if len(division.members) < SMALLEST_POOL), len(made)
        )
        if len(rest) < SMALLEST_POOL:
            whole = min(whole, len(made) - 1)
        if whole < 0:
            # A region that nobody needs.
            return []
        while whole and sum(len(d.members) for d in made[whole:]) + len(rest) < SMALLEST_POOL:
            whole -= 1
        divisions = [
            # Fewer pools than before, if the teams allowed up were too few to fill them.
            draw(self._chance, list(d.members), min(d.pools, len(d.members) // SMALLEST_POOL))
            for d in made[:whole]
        ]
        again = [*(d.members for d in made[whole:]), rest]
        waiting = [entry for members in again for entry in self._deserving(members)]
        cut = pyramid(self._chance, _in_club_order(waiting), above=whole)
        for number, division in enumerate(cut, start=1):
            above = {entry for pool in division for entry in pool}
            waiting = [entry for entry in waiting if entry not in above]
            held = {entry.club_id for entry in above}
            self._tables.chosen(above, [entry for entry in waiting if entry.club_id not in held])
            self._now |= dict.fromkeys(above, (level, whole + number))
        return divisions + cut

    def _deserving(self, members: dict[Entry, int]) -> list[Entry]:
        """The first to stay in the higher division first, and the new teams last, by chance."""
        ranked = [entry for entry in members if entry in self._old]
        new = sorted(entry for entry in members if entry not in self._old)
        self._chance.shuffle(new)
        ranked = self._tables.best_first(ranked)
        return sorted(ranked, key=lambda e: (members[e], self._old[e])) + new

    # Why.

    def _reasons(self, ladder: Ladder) -> dict[Entry, str]:
        reasons = {}
        for entry, old in self._old.items():
            if entry in self._now:
                says = self._tables.standings[entry].says
                if reason := self._reason(ladder, entry, says, old, self._now[entry]):
                    reasons[entry] = reason
        return reasons

    def _reason(self, ladder: Ladder, entry: Entry, says: str, old: Height, new: Height) -> str | None:
        way = "stays"
        if new != old:
            way = "up" if new < old else "down"
        if way in says or (way, says) == ("stays", "maybe down"):
            return None
        if way == "down":
            return self._why_down(entry, old, new)
        if entry in self._taken_over and (way == "up" or says == "down"):
            return "league_took_over"
        if way == "up":
            return "place_free"
        if says == "down":
            return "relegation_cancelled"
        if entry in self._behind_its_club or entry in self._sent_back:
            return "club_already_above"
        if says == "maybe up":
            return "not_among_best"
        raise RuntimeError(f"{ladder.category} {ladder.gender}: {entry} won its place up, and stays.")

    def _why_down(self, entry: Entry, old: Height, new: Height) -> str:
        committee = self._clubs.committee_of[entry.club_id]
        opened = new[0] == DEPARTMENTAL and not self._before[DEPARTMENTAL, committee]
        if old[0] == REGIONAL and opened:
            return "own_league_opened"
        before = entry._replace(number=entry.number - 1)
        came_down = before in self._old and self._old[before] < self._now.get(before, NOWHERE)
        if came_down and self._now[before] >= old:
            return "first_team_came_down"
        return "club_already_above" if entry in self._sent_back else "made_room"


def _in_club_order(entries: list[Entry]) -> list[Entry]:
    """The same places for each club, its teams in them by number."""
    of_club = defaultdict(list)
    for entry in sorted(entries, reverse=True):
        of_club[entry.club_id].append(entry)
    return [of_club[entry.club_id].pop() for entry in entries]
