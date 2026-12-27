"""What ghcr_cleanup.py keeps and deletes. Run from the repo root:

python3 -m unittest discover -s scripts/ci
"""

import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from ghcr_cleanup import KEEP, KEEP_PROMOTED, NOT_DEPLOYED, clean, pinned_digests, select

NOW = datetime(2027, 3, 7, tzinfo=timezone.utc)
OLD = NOW - timedelta(days=60)
# origin/main, newest first, longer than what the cleanup keeps of it.
MAIN = [f"{n:040x}" for n in range(KEEP + 20)]
# A commit merged on v0 after it left main: origin/main never contains it.
FIX = "f" * 40


def version(name, *tags, updated=OLD):
    return {"id": name, "digest": name, "tags": list(tags), "updated": updated}


def deleted(*versions, pinned=(), children=None):
    """What goes from a registry that also holds the commits of main it must keep."""
    newest = [version(sha, sha) for sha in MAIN[1:KEEP]]
    registry = [version(MAIN[0], MAIN[0], "latest"), *newest, *versions]
    doomed = select(
        registry, MAIN, set(pinned), lambda digest: (children or {}).get(digest, set()), NOW
    )
    return {v["digest"] for v in doomed}


class Select(unittest.TestCase):
    def test_keeps_a_promoted_fix_from_v0(self):
        self.assertEqual(deleted(version("fix", f"v0-{FIX}", f"prod-{FIX}")), set())

    def test_keeps_what_a_v0_image_points_at(self):
        versions = version("fix", f"v0-{FIX}", f"prod-{FIX}"), version("layer")
        self.assertEqual(deleted(*versions, children={"fix": {"layer"}}), set())

    def test_deletes_a_promoted_fix_that_lost_its_v0_tag(self):
        """Why a promotion adds `prod-` to the image and leaves `v0-` on it."""
        self.assertEqual(deleted(version("fix", f"prod-{FIX}")), {"fix"})

    def test_keeps_the_newest_commits_of_main(self):
        versions = [version(sha, sha) for sha in MAIN[KEEP:]]
        self.assertEqual(deleted(*versions), set(MAIN[KEEP:]))

    def test_keeps_the_newest_promoted_commits_however_old(self):
        promoted = MAIN[KEEP : KEEP + KEEP_PROMOTED + 1]
        versions = [version(sha, sha, f"prod-{sha}") for sha in promoted]
        self.assertEqual(deleted(*versions), {promoted[-1]})

    def test_keeps_a_pinned_image_and_a_push_in_progress(self):
        versions = version("pinned"), version("pushing", updated=NOW), version("unused")
        self.assertEqual(deleted(*versions, pinned={"pinned"}), {"unused"})


class PinnedDigests(unittest.TestCase):
    def test_only_a_package_no_cluster_runs_may_have_no_pin(self):
        with tempfile.TemporaryDirectory() as empty:
            for package in NOT_DEPLOYED:
                self.assertEqual(pinned_digests(package, Path(empty)), set())
            with self.assertRaises(RuntimeError):
                pinned_digests("backend", Path(empty))


class Clean(unittest.TestCase):
    def test_only_a_package_no_cluster_runs_may_be_missing(self):
        missing = urllib.error.HTTPError("", 404, "", {}, None)
        with mock.patch("ghcr_cleanup.request", side_effect=missing):
            for package in NOT_DEPLOYED:
                clean(package, MAIN, "owner", "repo", "token", False)
            with self.assertRaises(urllib.error.HTTPError):
                clean("backend", MAIN, "owner", "repo", "token", False)


if __name__ == "__main__":
    unittest.main()
