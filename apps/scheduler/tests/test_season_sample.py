"""
The simulator's aggregate behaviour, pinned. The seeded sample's report must
equal the committed tests/season_sample.txt: any change to the simulator's
rates, rules or random draws changes it.

A change meant to alter the simulator regenerates the file, from this
directory:

    python -m tests.season_sample --write

and commits it, so that the pull request shows how every average moved. A
change not meant to alter it, such as a refactor, must leave the file as it is.
"""

from tests.season_sample import REPORT_PATH, render_report


def test_the_seeded_sample_matches_the_committed_report():
    assert render_report() == REPORT_PATH.read_text(), (
        "The simulator's output changed. If that is intended, run "
        "`python -m tests.season_sample --write` and commit tests/season_sample.txt."
    )
