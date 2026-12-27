"""Plays the matches, all the time."""

import signal

# What asks `match` to stop.
STOP = {signal.SIGTERM, signal.SIGINT}
