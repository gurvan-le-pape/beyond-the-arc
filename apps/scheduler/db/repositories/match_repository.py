"""
All database operations for matches, their results, events, and scheduling.
No business logic — pure SQL in, data out.
"""

from dataclasses import dataclass
from datetime import datetime

import psycopg
from psycopg.types.json import Jsonb

from event_rules import EVENT_PLAYER_ROLES
from records import Event, ShotLocation
from simulation.event_generator import shot_zone


@dataclass
class ScheduledMatch:
    id: int
    home_team_id: int
    away_team_id: int
    starts_at: datetime
    level: str


def insert_scheduled_matches_bulk(
    cursor: psycopg.Cursor,
    rows: list[tuple],
) -> None:
    """
    Bulk insert scheduled matches.
    Each row: (matchday, starts_at, home_team_id, away_team_id)
    """
    cursor.executemany(
        """
        INSERT INTO matches (matchday, starts_at, home_team_id, away_team_id, status)
        VALUES (%s, %s, %s, %s, 'scheduled')
        """,
        rows,
    )


def claim_due_matches(cursor: psycopg.Cursor) -> list[ScheduledMatch]:
    """
    Move every due `scheduled` match to `generating` and return them, with their
    championship's level, earliest first.

    One statement, so the read and the claim cannot be separated: a match is
    returned only if this statement moved it out of `scheduled`.

    The subquery makes a poll with nothing due one index lookup. PostgreSQL
    overestimates the matches due, so without it every poll reads the whole
    table.
    """
    cursor.execute(
        """
        UPDATE matches m SET status = 'generating'
        FROM teams t
        JOIN pools p ON p.id = t.pool_id
        JOIN championships c ON c.id = p.championship_id
        WHERE t.id = m.home_team_id
          AND m.starts_at <= NOW() AND m.status = 'scheduled'
          AND (SELECT min(starts_at) FROM matches WHERE status = 'scheduled') <= NOW()
        RETURNING m.id, m.home_team_id, m.away_team_id, m.starts_at, c.level;
        """
    )
    # RETURNING has no ORDER BY.
    rows = sorted(cursor.fetchall(), key=lambda row: (row[3], row[0]))
    return [
        ScheduledMatch(
            id=row[0],
            home_team_id=row[1],
            away_team_id=row[2],
            starts_at=row[3],
            level=row[4],
        )
        for row in rows
    ]


_WITH_LEVEL = """
    SELECT m.id, m.home_team_id, m.away_team_id, m.starts_at, c.level
    FROM matches m
    JOIN teams t ON t.id = m.home_team_id
    JOIN pools p ON p.id = t.pool_id
    JOIN championships c ON c.id = p.championship_id
"""


def _scheduled_matches(rows) -> list[ScheduledMatch]:
    return [ScheduledMatch(*row) for row in sorted(rows, key=lambda row: (row[3], row[0]))]


def fetch_due_matches(
    cursor: psycopg.Cursor, after: datetime, until: datetime, limit: int | None = None
) -> list[ScheduledMatch]:
    """
    The `scheduled` matches whose kickoff is in (after, until], earliest first,
    at most `limit` of them (all with None). Reads only: the live engine is
    the only writer, so it marks them live when it writes their first events.
    """
    cursor.execute(
        _WITH_LEVEL
        + """
        WHERE m.id IN (
            SELECT id FROM matches
            WHERE status = 'scheduled' AND starts_at > %s AND starts_at <= %s
            ORDER BY starts_at, id
            LIMIT %s
        )
        """,
        (after, until, limit),
    )
    return _scheduled_matches(cursor.fetchall())


def fetch_live_matches(cursor: psycopg.Cursor) -> list[ScheduledMatch]:
    """Every `live` match, earliest kickoff first."""
    cursor.execute(_WITH_LEVEL + " WHERE m.status = 'live'")
    return _scheduled_matches(cursor.fetchall())


def fetch_match_events(cursor: psycopg.Cursor, matches: list[ScheduledMatch]) -> dict[int, list[Event]]:
    """
    The stored events of each match, in match order, as the simulator made
    them: players back in their roles, a timeout's team back as its side, and
    a shot's category read from its location (every stored shot lies in its
    category's zone).
    """
    sides = {}
    for match in matches:
        sides[match.id] = {match.home_team_id: "home", match.away_team_id: "away"}
    events: dict[int, list[Event]] = {match.id: [] for match in matches}
    cursor.execute(
        """
        SELECT match_id, event_type, occurred_at, period, clock_seconds,
               player_id, other_player_id, team_id, shot_x, shot_y
        FROM match_events
        WHERE match_id = ANY(%s)
        ORDER BY match_id, occurred_at, id
        """,
        (list(events),),
    )
    for match_id, event_type, occurred_at, period, clock, player, other, team, x, y in cursor:
        main_role, other_role = EVENT_PLAYER_ROLES[event_type]
        roles = {role: pid for role, pid in ((main_role, player), (other_role, other)) if pid is not None}
        location = ShotLocation(float(x), float(y)) if x is not None else None
        events[match_id].append(
            Event(
                event_type,
                roles,
                occurred_at=occurred_at,
                period=period,
                clock_seconds=clock,
                shot_location=location,
                shot_category=shot_zone(location) if location else None,
                team=sides[match_id][team] if team is not None else None,
            )
        )
    return events


def transition_match_status(
    cursor: psycopg.Cursor,
    match_id: int,
    expected: str,
    new: str,
) -> bool:
    """
    Move a match from `expected` to `new`. Returns False, changing nothing, if
    the match is no longer in `expected`.
    """
    cursor.execute(
        "UPDATE matches SET status = %s WHERE id = %s AND status = %s;",
        (new, match_id, expected),
    )
    return cursor.rowcount == 1


def reset_stuck_matches(cursor: psycopg.Cursor) -> int:
    """
    On scheduler startup, reset any matches stuck in 'generating' state
    back to 'scheduled' so they get retried.
    Returns the number of matches reset.
    """
    cursor.execute(
        """
        UPDATE matches SET status = 'scheduled'
        WHERE status = 'generating'
        RETURNING id;
        """
    )
    return cursor.rowcount


def update_match_result(
    cursor: psycopg.Cursor,
    match_id: int,
    home_score: int,
    away_score: int,
    overtime: bool,
    forfeit: bool,
    box_score: dict[str, dict],
    period_scores: tuple[list[int], list[int]],
    expected: str = "generating",
) -> None:
    """
    Complete a match that is in `expected` (being generated, or live), with
    its box score and its period scores, home then away (see
    compute_box_score and compute_period_scores). Raises if it no longer is,
    so the caller's transaction rolls back rather than replacing a result and
    adding a second set of events to it.
    """
    cursor.execute(
        """
        UPDATE matches
        SET home_team_score = %s,
            away_team_score = %s,
            overtime = %s,
            forfeit = %s,
            box_score = %s,
            home_period_scores = %s,
            away_period_scores = %s,
            status = 'completed'
        WHERE id = %s AND status = %s;
        """,
        (home_score, away_score, overtime, forfeit, Jsonb(box_score), *period_scores, match_id, expected),
    )
    if cursor.rowcount != 1:
        raise RuntimeError(f"Match {match_id} is not {expected}; its result was not saved.")


def event_players(event: Event) -> tuple[int | None, int | None]:
    """
    The event's (main, other) player ids, by EVENT_PLAYER_ROLES. Fails on a role
    the table does not name for the event's type, which would otherwise be lost.
    """
    main_role, other_role = EVENT_PLAYER_ROLES[event.event_type]
    roles = event.player_roles
    unexpected = set(roles) - {main_role, other_role}
    if unexpected:
        raise ValueError(f"{event.event_type}: unexpected roles {sorted(unexpected)}")
    return roles.get(main_role), roles.get(other_role)


_EVENT_COLUMNS = (
    "match_id", "event_type", "occurred_at", "shot_x", "shot_y", "player_id", "other_player_id",
    "period", "clock_seconds", "team_id", "inserted_at",
)


def _event_row(match_id: int, event: Event, team_ids: dict[str, int], inserted_at: datetime | None) -> tuple:
    """
    One event as a `match_events` row, in _EVENT_COLUMNS' order. A shot
    carries its location; any other event has neither coordinate. Its players
    go in the columns EVENT_PLAYER_ROLES names for its type, its game clock in
    `period` and `clock_seconds`, and the team of an event that names a side
    rather than a player in `team_id`, by `team_ids` ({"home": id, "away": id}).
    """
    location = event.shot_location
    player_id, other_player_id = event_players(event)
    return (
        match_id,
        event.event_type,
        event.occurred_at,
        location.x if location else None,
        location.y if location else None,
        player_id,
        other_player_id,
        event.period,
        event.clock_seconds,
        team_ids[event.team] if event.team else None,
        inserted_at,
    )


def copy_match_events(
    cursor: psycopg.Cursor,
    events: list[tuple[int, Event, dict[str, int]]],
    inserted_at: datetime,
) -> None:
    """
    Write many matches' events in one COPY, each `(match_id, event, team_ids)`,
    all written at `inserted_at`, which no event's `occurred_at` may follow.
    """
    with cursor.copy(f"COPY match_events ({', '.join(_EVENT_COLUMNS)}) FROM STDIN") as copy:
        for match_id, event, team_ids in events:
            copy.write_row(_event_row(match_id, event, team_ids, inserted_at))


def mark_failed(cursor: psycopg.Cursor, match_id: int) -> bool:
    """Move a scheduled or live match the engine could not write to `failed`."""
    cursor.execute(
        "UPDATE matches SET status = 'failed' WHERE id = %s AND status IN ('scheduled', 'live')",
        (match_id,),
    )
    return cursor.rowcount == 1


def mark_live(cursor: psycopg.Cursor, match_ids: list[int]) -> None:
    """Move matches from `scheduled` to `live`; raises unless every one still was scheduled."""
    cursor.execute(
        "UPDATE matches SET status = 'live' WHERE id = ANY(%s) AND status = 'scheduled'",
        (match_ids,),
    )
    if cursor.rowcount != len(match_ids):
        raise RuntimeError(f"{len(match_ids) - cursor.rowcount} of {len(match_ids)} matches were no longer scheduled.")


def insert_match_events_bulk(
    cursor: psycopg.Cursor,
    match_id: int,
    events: list[Event],
    team_ids: dict[str, int],
) -> None:
    """Insert all of a match's events, as the batch scheduler writes them: with no `inserted_at`."""
    cursor.executemany(
        f"INSERT INTO match_events ({', '.join(_EVENT_COLUMNS)}) VALUES ({', '.join(['%s'] * len(_EVENT_COLUMNS))})",
        [_event_row(match_id, event, team_ids, None) for event in events],
    )


@dataclass
class NextMatchday:
    pool_id: int
    matchday: int
    starts_at: datetime
    match_ids: list[int]


def fetch_next_matchdays(cursor: psycopg.Cursor, category: str, gender: str) -> list[NextMatchday]:
    """
    For every pool of the category and gender, its next matchday, when it can be played
    now: every earlier match of the pool is completed, and every match of that matchday
    is still scheduled, in the future.
    """
    cursor.execute(
        """
        WITH pool_matches AS (
            SELECT t.pool_id, m.id, m.matchday, m.status, m.starts_at
            FROM matches m
            JOIN teams t ON t.id = m.home_team_id
            JOIN pools p ON p.id = t.pool_id
            JOIN championships c ON c.id = p.championship_id
            WHERE c.category = %s AND c.gender = %s
        ),
        next AS (
            SELECT pool_id, min(matchday) AS matchday
            FROM pool_matches
            WHERE status <> 'completed'
            GROUP BY pool_id
        )
        SELECT pm.pool_id, pm.matchday, min(pm.starts_at), array_agg(pm.id ORDER BY pm.id)
        FROM pool_matches pm
        JOIN next n USING (pool_id, matchday)
        GROUP BY pm.pool_id, pm.matchday
        HAVING bool_and(pm.status = 'scheduled' AND pm.starts_at > now())
        ORDER BY pm.pool_id
        """,
        (category, gender),
    )
    return [NextMatchday(*row) for row in cursor.fetchall()]


def bring_forward(cursor: psycopg.Cursor, match_ids: list[int]) -> datetime | None:
    """
    Moves the matches' kickoff to the start of the minute after next, by the database's
    clock, the live engine's: it tips them off then. Only matches still scheduled move;
    returns the new kickoff, or None if any of them had changed meanwhile.
    """
    cursor.execute(
        """
        UPDATE matches SET starts_at = date_trunc('minute', now()) + interval '2 minutes'
        WHERE id = ANY(%s) AND status = 'scheduled' AND starts_at > now()
        RETURNING starts_at
        """,
        (match_ids,),
    )
    moved = cursor.fetchall()
    if len(moved) != len(match_ids):
        return None
    return moved[0][0]
