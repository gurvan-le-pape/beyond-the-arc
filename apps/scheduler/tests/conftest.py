"""Hypothesis settings for every property test."""

import tempfile

from hypothesis import settings
from hypothesis.configuration import set_hypothesis_home_dir

# Nothing under the working directory: the tests run in a container over a bind
# mount, where Hypothesis's `.hypothesis/` (its example database and a cache of
# the source's constants) would be owned by root on the host. Without a
# database a failure is not replayed by the next run; it prints the
# `@reproduce_failure` line that replays it instead. No deadline: a match
# simulation's time depends on the machine.
set_hypothesis_home_dir(f"{tempfile.gettempdir()}/hypothesis")
settings.register_profile("scheduler", database=None, deadline=None, print_blob=True)
settings.load_profile("scheduler")
