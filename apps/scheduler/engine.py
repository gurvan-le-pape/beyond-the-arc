"""
The live engine (ADR 0008): plays every match as wall-clock time passes.

One process, one loop. Every TICK_SECONDS it reads the database's clock, tips
off the matches that are due, advances every live match to that instant, and
writes the tick's events and status changes in one transaction. A match that
reaches its final whistle is completed in that same transaction, its result
computed from its events as stored, not from the engine's memory.

Its state lives in memory and in the event log only. On start it rebuilds
every live match from its events and pauses it until now: the time the engine
was down is a stoppage, not play. A match due less than LIVE_WINDOW ago tips
off as the engine reaches it, at its kickoff if that is under LATE_AFTER ago,
otherwise now; an older one is played whole in one tick, its events dated from
its kickoff, at most RECONSTRUCT_PER_TICK of them a tick so a backlog never
holds up the live ones.

One engine at a time: it holds a session advisory lock on the one connection
it writes through, and exits if that connection drops, which releases it.

Its metrics (ADR 0008, Observability) are served on METRICS_PORT by
run_scheduler.py, in either mode; only this module sets them:

- `engine_tick_lag_seconds`: now minus the instant the last tick advanced to.
  It grows when ticks stop or fall behind.
- `engine_tick_duration_seconds`: how long each tick took.
- `engine_live_matches`, `engine_events_written_total`, `engine_lock_held`.
- `engine_silent_matches`: live matches with no event for SILENT_AFTER of wall
  time, longer than any break; a match stuck without play while ticks run.
"""

import logging
import math
import os
import signal
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import psycopg
from prometheus_client import Counter, Gauge, Histogram

from config import FORFEIT_SCORE
from db import connection
from db.repositories import match_repository, team_repository
from db.repositories.match_repository import ScheduledMatch
from generation.match_generator import SimulatedMatch, draw_forfeit, summarize
from generation.season_generator import setup_season
from records import Event
from simulation.match_simulator import LiveMatch

logger = logging.getLogger(__name__)

TICK_SECONDS = 5
LIVE_WINDOW = timedelta(hours=3)
LATE_AFTER = timedelta(minutes=1)
RECONSTRUCT_PER_TICK = 200
# The advisory lock's key: any constant no other session takes.
LOCK_KEY = 80008
HEARTBEAT_SECONDS = 60
# Longer than half-time, the longest stretch of a match with no event.
SILENT_AFTER = timedelta(minutes=20)

TICK_DURATION = Histogram(
    "engine_tick_duration_seconds",
    "How long a tick took: tip-offs, advances and the write",
    buckets=(0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10),
)
LIVE_MATCHES = Gauge("engine_live_matches", "Matches the engine is playing")
SILENT_MATCHES = Gauge(
    "engine_silent_matches", "Live matches with no event for longer than any break"
)
EVENTS_WRITTEN = Counter("engine_events_written_total", "Events the engine has written")
LOCK_HELD = Gauge("engine_lock_held", "1 while this engine holds the one-engine lock")
_last_tick_at = time.time()
TICK_LAG = Gauge("engine_tick_lag_seconds", "Now minus the instant the last tick advanced to")
TICK_LAG.set_function(lambda: time.time() - _last_tick_at)


@dataclass
class Running:
    """A live match in memory: its row, its play, and the instant its wall seconds count from."""

    match: ScheduledMatch
    play: LiveMatch
    base: datetime
    home_ids: set[int]

    @property
    def team_ids(self) -> dict[str, int]:
        return {"home": self.match.home_team_id, "away": self.match.away_team_id}


@dataclass
class Write:
    """What one tick writes for one match."""

    running: Running
    events: list[Event]
    tips_off: bool = False
    forfeiter: str | None = None


@dataclass
class TickReport:
    tipped_off: int = 0
    completed: int = 0
    failed: list[int] = field(default_factory=list)
    events: int = 0


def seconds_until(now: datetime, base: datetime) -> int:
    """
    The last whole wall second since `base` an advance may reach at `now`. One
    second short, since events in a second are dated a millisecond apart
    after it, and none may be dated after the moment it is written.
    """
    return math.floor((now - base).total_seconds()) - 1


class Engine:
    def __init__(self, conn: psycopg.Connection) -> None:
        self.conn = conn
        self.running: dict[int, Running] = {}

    # ------------------------------------------------------------------
    # Start
    # ------------------------------------------------------------------

    def try_lock(self) -> bool:
        with self.conn.cursor() as cursor:
            cursor.execute("SELECT pg_try_advisory_lock(%s)", (LOCK_KEY,))
            held = cursor.fetchone()[0]
        LOCK_HELD.set(int(held))
        return held

    def now(self) -> datetime:
        with self.conn.cursor() as cursor:
            cursor.execute("SELECT clock_timestamp()")
            return cursor.fetchone()[0]

    def resume(self, now: datetime) -> int:
        """Rebuild every live match from its events, paused until `now`. Returns how many."""
        with self.conn.transaction(), self.conn.cursor() as cursor:
            live = match_repository.fetch_live_matches(cursor)
            players = self._players(cursor, live)
            events = match_repository.fetch_match_events(cursor, live)
        for match in live:
            home, away = players[match.home_team_id], players[match.away_team_id]
            play = LiveMatch.resume(home, away, match.starts_at, events[match.id])
            play.stop_until(seconds_until(now, match.starts_at))
            self.running[match.id] = Running(match, play, match.starts_at, {p.id for p in home})
        return len(live)

    # ------------------------------------------------------------------
    # Tick
    # ------------------------------------------------------------------

    def tick(self, now: datetime) -> TickReport:
        """Tip off what is due, advance every live match to `now`, and write it all."""
        writes = self._tip_off(now)
        for running in self.running.values():
            new = running.play.advance(seconds_until(now, running.base))
            if new or running.play.finished:
                writes.append(Write(running, new))
        report = TickReport(tipped_off=sum(w.tips_off for w in writes))
        try:
            with self.conn.transaction(), self.conn.cursor() as cursor:
                self._write(cursor, writes, now)
        except psycopg.OperationalError:
            raise
        except Exception:
            logger.exception("Tick at %s failed whole; writing its %s matches one by one.", now, len(writes))
            for write in writes:
                try:
                    with self.conn.transaction(), self.conn.cursor() as cursor:
                        self._write(cursor, [write], now)
                except psycopg.OperationalError:
                    raise
                except Exception:
                    match_id = write.running.match.id
                    logger.exception("Match %s: write failed, marking it failed.", match_id)
                    with self.conn.transaction(), self.conn.cursor() as cursor:
                        match_repository.mark_failed(cursor, match_id)
                    report.failed.append(match_id)
        for write in writes:
            match_id = write.running.match.id
            if match_id in report.failed or write.running.play.finished or write.forfeiter:
                self.running.pop(match_id, None)
                report.completed += match_id not in report.failed
            else:
                self.running[match_id] = write.running
            report.events += len(write.events)
        self._measure(now, report)
        return report

    def _measure(self, now: datetime, report: TickReport) -> None:
        global _last_tick_at
        _last_tick_at = now.timestamp()
        EVENTS_WRITTEN.inc(report.events)
        LIVE_MATCHES.set(len(self.running))
        SILENT_MATCHES.set(
            sum(
                1
                for r in self.running.values()
                if r.play.events and now - r.play.events[-1].occurred_at > SILENT_AFTER
            )
        )

    def _tip_off(self, now: datetime) -> list[Write]:
        """The due matches: forfeits recorded, others tipped off, the overdue ones played whole."""
        with self.conn.transaction(), self.conn.cursor() as cursor:
            recent = match_repository.fetch_due_matches(cursor, now - LIVE_WINDOW, now)
            overdue = match_repository.fetch_due_matches(
                cursor, datetime.min.replace(tzinfo=now.tzinfo), now - LIVE_WINDOW, RECONSTRUCT_PER_TICK
            )
            due = overdue + recent
            players = self._players(cursor, due)
        writes = []
        for match in due:
            home, away = players[match.home_team_id], players[match.away_team_id]
            overdue_match = now - match.starts_at > LIVE_WINDOW
            late = not overdue_match and now - match.starts_at > LATE_AFTER
            base = now - timedelta(seconds=1) if late else match.starts_at
            running = Running(match, LiveMatch(home, away, base), base, {p.id for p in home})
            forfeiter = draw_forfeit(match.level)
            if forfeiter:
                writes.append(Write(running, [], tips_off=True, forfeiter=forfeiter))
                continue
            until = math.inf if overdue_match else seconds_until(now, base)
            writes.append(Write(running, running.play.advance(until), tips_off=True))
        return writes

    def _write(self, cursor: psycopg.Cursor, writes: list[Write], now: datetime) -> None:
        tipping_off = [w.running.match.id for w in writes if w.tips_off]
        if tipping_off:
            match_repository.mark_live(cursor, tipping_off)
        match_repository.copy_match_events(
            cursor, [(w.running.match.id, e, w.running.team_ids) for w in writes for e in w.events], now
        )
        for write in writes:
            if write.forfeiter:
                self._record_forfeit(cursor, write.running.match, write.forfeiter)
        finished = [w.running for w in writes if not w.forfeiter and w.running.play.finished]
        if finished:
            self._complete(cursor, finished)

    def _complete(self, cursor: psycopg.Cursor, finished: list[Running]) -> None:
        """Complete matches at their final whistle, their results computed from their events as stored."""
        stored = match_repository.fetch_match_events(cursor, [r.match for r in finished])
        players = self._players(cursor, [r.match for r in finished])
        for running in finished:
            match = running.match
            home, away = players[match.home_team_id], players[match.away_team_id]
            replayed = LiveMatch.resume(home, away, running.base, stored[match.id])
            result: SimulatedMatch = summarize(replayed.result(), running.home_ids)
            match_repository.update_match_result(
                cursor,
                match.id,
                result.home_score,
                result.away_score,
                result.overtime,
                forfeit=False,
                box_score=result.box_score,
                period_scores=result.period_scores,
                expected="live",
            )

    @staticmethod
    def _record_forfeit(cursor: psycopg.Cursor, match: ScheduledMatch, forfeiter: str) -> None:
        home_score, away_score = (0, FORFEIT_SCORE) if forfeiter == "home" else (FORFEIT_SCORE, 0)
        match_repository.update_match_result(
            cursor,
            match.id,
            home_score,
            away_score,
            overtime=False,
            forfeit=True,
            box_score={},
            period_scores=([], []),
            expected="live",
        )

    @staticmethod
    def _players(cursor: psycopg.Cursor, matches: list[ScheduledMatch]) -> dict:
        team_ids = sorted({t for m in matches for t in (m.home_team_id, m.away_team_id)})
        return team_repository.fetch_players_for_teams(cursor, team_ids) if team_ids else {}


# ---------------------------------------------------------------------------
# Process
# ---------------------------------------------------------------------------


class EngineProcess:
    """The long-running process: season setup, the lock, then the tick loop until SIGTERM."""

    def __init__(self) -> None:
        self._stopping = False

    def run(self) -> None:
        signal.signal(signal.SIGTERM, self._request_stop)
        with connection.get_pool().connection() as conn, conn.cursor() as cursor:
            reset = match_repository.reset_stuck_matches(cursor)
        if reset:
            logger.warning("Reset %s stuck 'generating' match(es) to 'scheduled'.", reset)
        setup_season()

        with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as conn:
            engine = Engine(conn)
            while not engine.try_lock():
                logger.info("Another engine holds the lock; waiting.")
                if self._sleep(TICK_SECONDS):
                    return
            resumed = engine.resume(engine.now())
            logger.info("Engine started: %s live match(es) resumed, ticking every %ss.", resumed, TICK_SECONDS)
            self._loop(engine)

    def _loop(self, engine: Engine) -> None:
        last_heartbeat = time.monotonic()
        totals = TickReport()
        while not self._stopping:
            started = time.monotonic()
            with TICK_DURATION.time():
                report = engine.tick(engine.now())
            totals.tipped_off += report.tipped_off
            totals.completed += report.completed
            totals.events += report.events
            totals.failed += report.failed
            if report.failed:
                logger.error("Matches failed: %s.", report.failed)
            if started - last_heartbeat >= HEARTBEAT_SECONDS:
                logger.info(
                    "Last minute: %s live, %s tipped off, %s completed, %s events, %s failed; tick took %.0f ms.",
                    len(engine.running), totals.tipped_off, totals.completed, totals.events,
                    len(totals.failed), (time.monotonic() - started) * 1000,
                )
                last_heartbeat, totals = started, TickReport()
            if self._sleep(TICK_SECONDS - (time.monotonic() - started)):
                return

    def _request_stop(self, signum, frame) -> None:
        self._stopping = True

    def _sleep(self, seconds: float) -> bool:
        """Sleep up to `seconds` in short steps, so SIGTERM ends it; True if stopping."""
        deadline = time.monotonic() + max(0.0, seconds)
        while not self._stopping and time.monotonic() < deadline:
            time.sleep(min(0.2, deadline - time.monotonic()))
        return self._stopping
