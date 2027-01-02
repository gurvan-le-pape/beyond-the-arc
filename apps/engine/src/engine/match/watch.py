"""What `/metrics` says of the matches, read by the status server while the loop goes on."""

import time
from collections.abc import Iterator

from prometheus_client import REGISTRY, Histogram
from prometheus_client.core import GaugeMetricFamily
from prometheus_client.registry import Collector

from engine.match.storage import Standing

# A turn starts every five seconds: from there on, the next one waits for it.
TURN_SECONDS = Histogram(
    "engine_turn_seconds",
    "How long a turn took, from reading what is due to the end of the write",
    buckets=(0.1, 0.25, 0.5, 1, 2, 3, 4, 5, 10, 30),
)


class Watch(Collector):
    """Of an engine that does not hold the lock, it says so and nothing of the matches: a zero
    would say that all is well."""

    def __init__(self) -> None:
        # Replaced whole: another thread reads it.
        self._last: tuple[float, Standing | None] | None = None

    def lock_taken(self) -> None:
        """Late from now on, until the first turn is written."""
        self._last = (time.monotonic(), None)

    def turn_written(self, began: float, standing: Standing) -> None:
        """One that began at that instant of `time.monotonic`, and how the matches stand after it."""
        self._last = (began, standing)

    def stop(self) -> None:
        self._last = None

    def collect(self) -> Iterator[GaugeMetricFamily]:
        last = self._last
        yield GaugeMetricFamily(
            "engine_playing", "1 while this engine holds the lock, 0 otherwise", int(last is not None)
        )
        if last is None:
            return
        began, standing = last
        # Worked out when it is read, so that it grows while the loop hangs.
        yield GaugeMetricFamily(
            "engine_behind_seconds",
            "Time since the last turn written began, or since the lock was taken",
            time.monotonic() - began,
        )
        if standing is None:
            return
        for name, says, value in (
            ("live_matches", "Matches being played", standing.live),
            ("late_matches", "Matches whose time has come and that have not started", standing.late),
            ("oldest_late_match_seconds", "How late the oldest of them is", standing.oldest_late_seconds),
            ("matches_without_result", "Matches set aside, which wait for somebody", standing.without_result),
        ):
            yield GaugeMetricFamily(f"engine_{name}", says, value)


WATCH = Watch()
REGISTRY.register(WATCH)
