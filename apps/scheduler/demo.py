"""
Brings one pool's next matchday forward to now, on staging, to show matches played live
(an interview, a rehearsal). In a kubectl exec on the scheduler's pod:

    python -m demo                      # senior men
    python -m demo --category U18 --gender female

It picks, at random, a pool of the category and gender whose earlier matches are all
completed and whose next matchday is still to come, and moves that whole matchday's
kickoff to the start of the minute after next. Nothing else changes: they are the
season's own matches, played by the scheduler as any other, a few days early. The pool
then plays its following matchday at its usual weekend slot, so no team plays twice in a
week; its standings run ahead of the rest of its championship until the weekend.

In ENGINE_MODE=live the engine tips them off then and plays them for about 1h30; in batch
mode they are generated whole at the next poll.

Refused unless DEMO_ALLOWED=true, which only staging sets (infra/k8s/app/staging): on
production, every match is played at its scheduled time.
"""

import argparse
import logging
import os
import random
import sys

from config import CATEGORIES, GENDERS
from db import connection
from db.repositories import match_repository

logger = logging.getLogger(__name__)


def bring_matchday_forward(category: str, gender: str) -> match_repository.NextMatchday | None:
    """Moves one eligible pool's next matchday to now; None when no pool has one."""
    with connection.get_pool().connection() as conn, conn.cursor() as cursor:
        candidates = match_repository.fetch_next_matchdays(cursor, category, gender)
        if not candidates:
            return None
        chosen = random.choice(candidates)
        kickoff = match_repository.bring_forward(cursor, chosen.match_ids)
        if kickoff is None:
            # Raised inside the connection's block, so the partial move is rolled back.
            raise RuntimeError(f"Pool {chosen.pool_id}: its matches changed meanwhile; run it again.")
        chosen.starts_at = kickoff
        return chosen


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--category", choices=CATEGORIES, default="Seniors")
    parser.add_argument("--gender", choices=GENDERS, default="male")
    args = parser.parse_args(argv)

    if os.environ.get("DEMO_ALLOWED") != "true":
        print("Refused: DEMO_ALLOWED is not true. Only staging sets it.", file=sys.stderr)
        return 2

    connection.initialize()
    try:
        moved = bring_matchday_forward(args.category, args.gender)
    finally:
        # Closed here: left to the interpreter's exit, the pool's threads cannot be joined.
        connection.get_pool().close()
    if moved is None:
        print(f"No {args.category} {args.gender} pool has a next matchday to bring forward.", file=sys.stderr)
        return 1
    print(
        f"Pool {moved.pool_id}, matchday {moved.matchday}: {len(moved.match_ids)} matches "
        f"kick off at {moved.starts_at:%H:%M:%S %Z} (matches {', '.join(map(str, moved.match_ids))})."
    )
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    sys.exit(main())
