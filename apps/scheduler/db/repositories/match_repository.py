"""
All database operations for matches, their results, events, and scheduling.
No business logic — pure SQL in, data out.
"""

from dataclasses import dataclass
from datetime import datetime

import psycopg
from psycopg.types.json import Jsonb

from event_rules import EVENT_PLAYER_ROLES
from records import Event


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
) -> None:
    """
    Complete a match that is being generated, with its box score and its
    period scores, home then away (see compute_box_score and
    compute_period_scores). Raises if it no longer is, so the caller's transaction
    rolls back rather than replacing a result and adding a second set of events
    to it.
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
        WHERE id = %s AND status = 'generating';
        """,
        (home_score, away_score, overtime, forfeit, Jsonb(box_score), *period_scores, match_id),
    )
    if cursor.rowcount != 1:
        raise RuntimeError(f"Match {match_id} is not generating; its result was not saved.")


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


def insert_match_events_bulk(
    cursor: psycopg.Cursor,
    match_id: int,
    events: list[Event],
    team_ids: dict[str, int],
) -> None:
    """
    Insert all of a match's events.
    A shot carries its location; any other event has neither coordinate. An
    event's players go in the columns EVENT_PLAYER_ROLES names for its type,
    its game clock in `period` and `clock_seconds`, and the team of an event
    that names a side rather than a player in `team_id`, by `team_ids`
    ({"home": id, "away": id}).
    """
    rows = []
    for event in events:
        location = event.shot_location
        player_id, other_player_id = event_players(event)
        rows.append((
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
        ))

    cursor.executemany(
        """
        INSERT INTO match_events
            (match_id, event_type, occurred_at, shot_x, shot_y, player_id, other_player_id, period, clock_seconds,
             team_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        rows,
    )
