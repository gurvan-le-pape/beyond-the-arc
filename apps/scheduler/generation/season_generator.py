"""
Season setup: runs once at the start of a season, one transaction per league, and skips a
league that already has teams in this season's championships.

For each league, gender and category:
  1. Draw each committee's entries: which clubs field teams, and their numbers
  2. Split each committee's entries between its departmental championships
     and the league's regional ones (REGIONAL_SHARE regional)
  3. Create the championships and pools, then each pool's teams, their players
     and the pool's round-robin schedule (match shells with starts_at)

A team is created in its pool, so every team has one.
"""

import logging
import math
import os
import random
from string import ascii_uppercase

from config import (
    CATEGORIES,
    GENDERS,
    REGIONAL_SHARE,
    ROSTER_SIZE,
    SEASON_START_WEEK,
    SEASON_START_YEAR,
    SEASON_YEAR,
)
from db import connection
from db.repositories import championship_repository, match_repository, team_repository
from utils.division_utils import compute_divisions_and_pools
from utils.player_utils import (
    generate_player_birthdate,
    generate_player_build,
    generate_player_height,
    generate_player_name,
    generate_player_weight,
    generate_roster_positions,
)
from utils.schedule_utils import build_round_robin_schedule, compute_matchday_datetime

logger = logging.getLogger(__name__)

# A club's entry in one championship: (club_id, team number within the club).
Entry = tuple[int, int]


def setup_season() -> None:
    """Set up each selected league not yet set up for SEASON_YEAR, one transaction each."""
    logger.info("Starting season setup.")
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        league_ids = _selected_leagues(team_repository.fetch_league_ids(cursor))

    for league_id in league_ids:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            done = team_repository.league_has_teams(cursor, league_id, SEASON_YEAR)
        if done:
            logger.info("League %s: already set up for %s, skipping.", league_id, SEASON_YEAR)
            continue
        setup_league(league_id)

    logger.info("Season setup complete.")


def _selected_leagues(league_ids: list[int]) -> list[int]:
    """
    The leagues that get a season: those SEASON_LEAGUE_IDS lists ("5,2"), or all of them
    when it is not set. Anything else in it raises, an empty value included: falling back
    to every league would fill the disk of a host sized for two.
    """
    setting = os.environ.get("SEASON_LEAGUE_IDS")
    if setting is None:
        return league_ids
    try:
        selected = {int(value) for value in setting.split(",")}
    except ValueError:
        raise ValueError(f"SEASON_LEAGUE_IDS must be league ids separated by commas, got {setting!r}") from None
    unknown = sorted(selected.difference(league_ids))
    if unknown:
        raise ValueError(f"SEASON_LEAGUE_IDS names leagues that do not exist: {unknown}")
    logger.info("Season limited to leagues %s.", sorted(selected))
    return sorted(selected)


def setup_league(league_id: int) -> None:
    """Create a league's championships, pools, teams, players and match schedule."""
    # One transaction for the whole league: a league with any team is skipped
    # on restart, so an interrupted setup must leave nothing behind. The
    # pool's connection() commits on a clean exit and rolls back on an
    # exception.
    try:
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            clubs_by_committee = {
                committee_id: team_repository.fetch_club_ids_for_committee(cursor, committee_id)
                for committee_id in team_repository.fetch_committee_ids_for_league(cursor, league_id)
            }
            for gender in GENDERS:
                for category in CATEGORIES:
                    regional: list[Entry] = []
                    for committee_id, club_ids in clubs_by_committee.items():
                        if not club_ids:
                            logger.warning("Committee %s: no clubs found, skipping.", committee_id)
                            continue
                        departmental, promoted = _split_departmental_regional(_draw_entries(club_ids))
                        _create_championships(cursor, departmental, category, gender, "departmental")
                        regional.extend(promoted)
                    _create_championships(cursor, regional, category, gender, "regional")
    except Exception:
        logger.exception("League %s: setup failed, rolled back.", league_id)
        raise
    logger.info("League %s: championships, teams and schedule committed.", league_id)


def _draw_entries(club_ids: list[int]) -> list[Entry]:
    """
    Draws a committee's entries for one gender and category: slightly more
    than one per club, so some clubs field several teams, numbered from 1.
    """
    num_entries = math.ceil(len(club_ids) + math.sqrt(len(club_ids)))
    club_team_count: dict[int, int] = dict.fromkeys(club_ids, 0)
    entries: list[Entry] = []
    for _ in range(num_entries):
        club_id = random.choice(club_ids)
        club_team_count[club_id] += 1
        entries.append((club_id, club_team_count[club_id]))
    return entries


def _create_championships(
    cursor,
    entries: list[Entry],
    category: str,
    gender: str,
    level: str,
) -> None:
    teams_per_pool_per_division = compute_divisions_and_pools(len(entries))
    entries = list(entries)
    random.shuffle(entries)

    position = 0
    for division, teams_per_pool in enumerate(teams_per_pool_per_division, start=1):
        championship_id = championship_repository.insert_championship(
            cursor,
            category=category,
            gender=gender,
            level=level,
            season_year=SEASON_YEAR,
            division=division,
        )
        for index, count in enumerate(teams_per_pool):
            pool_entries = entries[position : position + count]
            position += count
            pool_id = championship_repository.insert_pool(cursor, championship_id, ascii_uppercase[index])
            team_ids = team_repository.insert_teams(
                cursor, [(pool_id, club_id, number) for club_id, number in pool_entries]
            )
            _generate_players(cursor, team_ids, gender, category)
            _schedule_pool(cursor, pool_id, team_ids, category)


def _generate_players(
    cursor,
    team_ids: list[int],
    gender: str,
    category: str,
) -> None:
    rows = []
    for team_id in team_ids:
        positions = generate_roster_positions(ROSTER_SIZE)
        for number, position in enumerate(positions, start=1):
            build = generate_player_build(position)
            rows.append((
                generate_player_name(gender),
                number,
                position,
                generate_player_height(category, gender, build),
                generate_player_weight(category, gender, build),
                generate_player_birthdate(category),
                team_id,
            ))
    team_repository.insert_players(cursor, rows)


def _schedule_pool(cursor, pool_id: int, team_ids: list[int], category: str) -> None:
    """Inserts the pool's full round-robin schedule as match shells."""
    if len(team_ids) < 2:
        logger.warning("Pool %s has fewer than 2 teams, skipping schedule.", pool_id)
        return

    match_rows: list[tuple] = []
    for matchday, pairs in enumerate(build_round_robin_schedule(team_ids), start=1):
        starts_at = compute_matchday_datetime(SEASON_START_WEEK, SEASON_START_YEAR, matchday, pool_id, category)
        for home_id, away_id in pairs:
            match_rows.append((matchday, starts_at, home_id, away_id))

    match_repository.insert_scheduled_matches_bulk(cursor, match_rows)


def _split_departmental_regional(entries: list[Entry]) -> tuple[list[Entry], list[Entry]]:
    """
    Split entries into departmental and regional, REGIONAL_SHARE of them
    regional. Only a club's first team (number 1) can go up to regional level.
    """
    always_departmental = [e for e in entries if e[1] > 1]
    candidates = [e for e in entries if e[1] == 1]

    num_regional = math.ceil(REGIONAL_SHARE * len(entries))
    remaining_slots = len(entries) - num_regional - len(always_departmental)

    random.shuffle(candidates)
    departmental = always_departmental + candidates[:remaining_slots]
    regional = candidates[remaining_slots:]

    return departmental, regional
