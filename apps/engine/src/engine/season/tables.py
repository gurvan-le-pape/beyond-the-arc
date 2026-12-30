"""What the final tables of a season say of who moves, and the ties they had to end for it."""

from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from fractions import Fraction

from engine.season.championships import Championship, Places
from engine.season.last_season import PastPool
from engine.season.pools import Entry
from engine.shared.ranking import Tie, final_table, separate

# The first to separate two teams is the one that counts.
CRITERIA = ("wins_between", "difference_between", "points_scored", "draw")

# A pool, and the rank its teams share.
type TieKey = tuple[int, int]


@dataclass(frozen=True, slots=True)
class Standing:
    """A team's place in its pool once every tie is ended, and what it did there."""

    # From 1, the best first, then from 1, the last first.
    place: int
    from_last: int
    won: Fraction
    difference: Fraction
    # What the place says: "up", "maybe up", "stays", "maybe down" or "down".
    says: str


class Tables:
    """The tables of one category and gender."""

    def __init__(
        self,
        championships: Iterable[tuple[Championship, list[PastPool]]],
        *,
        season: int,
        rules_version: int,
    ) -> None:
        self.standings: dict[Entry, Standing] = {}
        # What ended the ties each time it chose between two teams.
        self.decided_by = Counter()
        self._season = season
        self._rules_version = rules_version
        self._orders = {}
        self._all_ties: dict[TieKey, Tie] = {}
        # A tied team's tie, and its place in it, from 0.
        self._tied: dict[Entry, tuple[TieKey, int]] = {}
        self._kept: set[TieKey] = set()
        self._counted = set()
        for championship, pools in championships:
            for pool in pools:
                self._read(pool, championship.up, championship.down)

    @property
    def ties(self) -> list[Tie]:
        """Those at a place that says or decided who moves, by pool, the best teams first."""
        return [self._all_ties[key] for key in sorted(self._kept)]

    def order(self, pool: PastPool) -> list[Entry]:
        """The best first, and never two level."""
        return self._orders[pool.id]

    def best_first(self, entries: Iterable[Entry]) -> list[Entry]:
        """Teams of several pools: by place, then the share of matches won, then the point
        difference for each match. A club's number comes only after all of these."""
        return sorted(entries, key=self._merit)

    def worst_first(self, entries: Iterable[Entry]) -> list[Entry]:
        """The same, with places counted from the last."""

        def key(entry: Entry) -> tuple:
            standing = self.standings[entry]
            return standing.from_last, standing.won, standing.difference, -entry.club_id, -entry.number

        return sorted(entries, key=key)

    def chosen(self, taken: Iterable[Entry], others: Iterable[Entry]) -> None:
        """Say that `taken` were chosen before `others`, for the better or for the worse. A tie
        with teams of both is then one that decided."""
        places = defaultdict(lambda: ([], []))
        for side, entries in enumerate((taken, others)):
            for entry in entries:
                if entry in self._tied:
                    key, place = self._tied[entry]
                    places[key][side].append(place)
        for key, sides in places.items():
            if all(sides):
                better, worse = sorted(sides)
                self._decided(key, max(better), min(worse))

    def _decided(self, key: TieKey, last: int, first: int) -> None:
        if last > first:
            # Something else than their order chose.
            return
        self._kept.add(key)
        if (key, last, first) not in self._counted:
            self._counted.add((key, last, first))
            between = self._all_ties[key].separated_by[last:first]
            self.decided_by[min(between, key=CRITERIA.index)] += 1

    def _merit(self, entry: Entry) -> tuple:
        standing = self.standings[entry]
        return standing.place, -standing.won, -standing.difference, entry

    def _read(self, pool: PastPool, up: Places, down: Places) -> None:
        table = final_table(pool.teams, pool.results)
        size, matches = len(table), 2 * (len(table) - 1)
        ranks = Counter(row.rank for row in table)
        place_of = {row.team: row.rank for row in table}
        for rank in [rank for rank, teams in ranks.items() if teams > 1]:
            tie = separate(
                table, pool.results, rank,
                rules_version=self._rules_version, season=self._season, pool=pool.id,
            )
            key = pool.id, rank
            self._all_ties[key] = tie
            for place, team in enumerate(tie.teams):
                self._tied[pool.teams[team]] = key, place
                place_of[team] += place
            if len({says(place_of[team], size, up, down) for team in tie.teams}) > 1:
                self._kept.add(key)
        for row in table:
            place = place_of[row.team]
            self.standings[pool.teams[row.team]] = Standing(
                place, size + 1 - place, Fraction(row.won, matches), Fraction(row.difference, matches),
                says(place, size, up, down),
            )
        self._orders[pool.id] = [pool.teams[team] for team in sorted(place_of, key=place_of.get)]


def says(place: int, size: int, up: Places, down: Places) -> str:
    """What a place announces in a pool of `size` teams, before anything can stop it."""
    from_last = size + 1 - place
    if place <= up.sure:
        return "up"
    if up.shared and place == up.sure + 1:
        return "maybe up"
    if from_last <= down.sure:
        return "down"
    if down.shared and from_last == down.sure + 1:
        return "maybe down"
    return "stays"
