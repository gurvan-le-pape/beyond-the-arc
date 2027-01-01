"""The averages of the play, held to the committed report: a change that moves them shows by how
much, and one that should not cannot do it unseen."""

from tests.season_sample import REPORT, render


def test_the_averages_are_the_committed_ones():
    assert render() == REPORT.read_text(), (
        "The play has changed. If it was meant to: "
        "PYTHONPATH=src python -m tests.season_sample --write, then say why in the pull request."
    )
