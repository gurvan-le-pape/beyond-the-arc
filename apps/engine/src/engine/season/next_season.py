"""A season made from the one before: the players first, then their teams, then who goes up and
down, and the matches."""

import random
from collections import Counter, defaultdict

from engine.season.last_season import LastSeason
from engine.season.movement import move
from engine.season.newcomers import next_registrations
from engine.season.tables import CRITERIA, Tables
from engine.season.teams import Team, make_teams
from engine.season.whole_season import Season, calendar_of, entries_of, those_that_play
from engine.shared.settings import RULES_VERSION


def next_season(last: LastSeason) -> Season:
    """The same season before gives the same one after, so that a trial shows what the real
    command then writes."""
    year = last.year + 1
    clubs = last.clubs
    registrations, stopped = next_registrations(
        last.registrations, _teams_before(last), clubs.committee_of, last.last_player_id
    )
    made, without_team = make_teams(registrations, clubs.committee_of, year)

    entries, championships = entries_of(made), defaultdict(list)
    for championship, pools in last.championships:
        championships[championship.category, championship.gender].append((championship, pools))
    ladders, left_out, ties, reasons, decided_by = [], [], [], {}, Counter()
    for category, gender in sorted(entries.keys() | championships.keys()):
        of_group = championships[category, gender]
        chance = random.Random(f"championships of {year}, {category} {gender}")
        tables = Tables(of_group, season=last.year, rules_version=RULES_VERSION)
        moved = move(chance, category, gender, of_group, tables, entries.get((category, gender), []), clubs)
        ladders.append(moved.ladder)
        left_out += [(category, gender, entry) for entry in moved.left_out]
        reasons |= {(category, gender, entry): reason for entry, reason in moved.reasons.items()}
        ties += tables.ties
        decided_by += tables.decided_by

    playing, homeless = those_that_play(made, left_out)
    without_team += homeless
    counts = {
        "Players who stopped": stopped,
        "Players who started": len(registrations) + stopped - len(last.registrations),
        "Players who changed club": _changed_club(last, playing),
        **{f"Teams, {reason}": number for reason, number in sorted(Counter(reasons.values()).items())},
        "Teams no championship can take": len(left_out),
        "Ties ended": len(ties),
        **{f"Movements decided by {name}": decided_by[name] for name in CRITERIA},
    }
    calendar = calendar_of(ladders, clubs, year)
    return Season(year, calendar, playing, without_team, ties, reasons, counts)


def _teams_before(last: LastSeason) -> Counter:
    return Counter(
        (entry.club_id, championship.gender, championship.category)
        for championship, pools in last.championships
        for pool in pools
        for entry in pool.teams.values()
    )


def _changed_club(last: LastSeason, teams: list[Team]) -> int:
    """Only those who find a team elsewhere move."""
    before = {r.player.id: r.club_id for r in last.registrations}
    return sum(
        before.get(r.player.id, r.club_id) != r.club_id for team in teams for r in team.players.values()
    )
