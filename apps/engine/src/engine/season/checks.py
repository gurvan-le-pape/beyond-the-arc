"""What the database cannot refuse by itself, read back from the rows before they are kept."""

import psycopg

from engine.shared.settings import (
    LARGEST_ONLY_POOL,
    LARGEST_POOL,
    LARGEST_TEAM,
    NATIONAL_POOL_SIZE,
    SMALLEST_POOL,
    SMALLEST_TEAM,
)

LIMITS = {
    "smallest_team": SMALLEST_TEAM,
    "largest_team": LARGEST_TEAM,
    "smallest_pool": SMALLEST_POOL,
    "largest_pool": LARGEST_POOL,
    "largest_only_pool": LARGEST_ONLY_POOL,
    "national_pool": NATIONAL_POOL_SIZE,
}

# Each reads the numbers of what breaks it.
RULES = {
    "a team has 8 to 12 players": """
        SELECT teams.id
        FROM teams LEFT JOIN registrations ON registrations.team_id = teams.id
        WHERE teams.season = %(year)s
        GROUP BY teams.id
        HAVING count(player_id) NOT BETWEEN %(smallest_team)s AND %(largest_team)s""",
    "a pool has 8 to 12 teams, up to 15 when it is the only one, and ten when it is national": """
        SELECT id
        FROM (
          SELECT pools.id, level, count(teams.id) AS teams,
            count(*) OVER (PARTITION BY championship_id) AS pools
          FROM pools
          JOIN championships ON championships.id = championship_id
          LEFT JOIN teams ON teams.pool_id = pools.id
          WHERE pools.season = %(year)s
          GROUP BY pools.id, level, championship_id) AS sizes
        WHERE CASE WHEN level = 'national' THEN teams <> %(national_pool)s
          ELSE teams NOT BETWEEN %(smallest_pool)s
            AND CASE WHEN pools = 1 THEN %(largest_only_pool)s ELSE %(largest_pool)s END
          END""",
    # The database takes a match once at each other's, and between teams of the pool only: the
    # right number of matches is then every one of them.
    "every team of a pool meets every other at home and away": """
        SELECT pools.id
        FROM pools
        LEFT JOIN (SELECT pool_id, count(*) AS teams FROM teams GROUP BY pool_id) AS sizes
          ON sizes.pool_id = pools.id
        LEFT JOIN (SELECT pool_id, count(*) AS matches FROM matches GROUP BY pool_id) AS played
          ON played.pool_id = pools.id
        WHERE pools.season = %(year)s
          AND matches IS DISTINCT FROM teams * (teams - 1)""",
    "a team plays once in a round": """
        SELECT team_id
        FROM (
          SELECT home_team_id AS team_id, pool_id, round FROM matches
          UNION ALL SELECT away_team_id, pool_id, round FROM matches) AS sides
        JOIN pools ON pools.id = pool_id
        WHERE season = %(year)s
        GROUP BY team_id, round
        HAVING count(*) > 1""",
    "a team plays once in a weekend": """
        SELECT team_id
        FROM (
          SELECT home_team_id AS team_id, pool_id, starts_at FROM matches
          UNION ALL SELECT away_team_id, pool_id, starts_at FROM matches) AS sides
        JOIN pools ON pools.id = pool_id
        WHERE season = %(year)s
        GROUP BY team_id, date_trunc('week', starts_at, 'Europe/Paris')
        HAVING count(*) > 1""",
    "fewer places down are shared than there are pools": """
        SELECT championships.id
        FROM championships LEFT JOIN pools ON pools.championship_id = championships.id
        WHERE championships.season = %(year)s
        GROUP BY championships.id
        HAVING down_shared > 0 AND down_shared >= count(pools.id)""",
}


class Broken(Exception):
    """The season breaks a rule, and is not kept."""


def check(connection: psycopg.Connection, year: int) -> None:
    """Inside the transaction that wrote the season."""
    # The tables were just filled, and what PostgreSQL knows of their size may be nothing. It
    # then compares every row with every other, for minutes, with the transaction open.
    connection.execute("SET LOCAL enable_nestloop = off")
    broken = []
    for rule, query in RULES.items():
        ids = [id_ for (id_,) in connection.execute(query, {"year": year, **LIMITS})]
        if ids:
            broken.append(f"{rule}: {len(ids)} break it, number {min(ids)} first")
    if broken:
        raise Broken("; ".join(broken))
