"""Deletes old image versions from GHCR; only reports them unless DELETE=true.

Every image is an index pointing at untagged manifests, so "untagged" does not
mean unused: the manifests of a kept index are read from the registry and kept.
Nothing is deleted from a package until all of its kept indexes have been read.

Kept: every tag that is neither a commit SHA nor `prod-<sha>` (`latest`, and `v0-<sha>`,
which alone keeps a fix built on v0: origin/main does not contain its commit), the newest
KEEP commits of origin/main that have an image, the newest KEEP_PROMOTED that were
promoted to production (`prod-<sha>`, ci.yml's promote job), however old, the digests infra/k8s/app/*/kustomization.yaml
pin, whatever a kept index points at, and anything updated in the last
MIN_AGE_DAYS, which covers a push in progress. A pinned digest that is not in
the registry fails the run: a recreated `app` Application would start from it.

Run from a full clone, with GITHUB_TOKEN and GITHUB_REPOSITORY set.
"""

import base64
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

# The images scripts/ci/images.sh lists.
PACKAGES = ("backend", "backend-migrate", "scheduler", "frontend", "web", "api", "engine")
# Those no cluster runs yet: no overlay pins them, and the registry may not have them.
NOT_DEPLOYED = {"web", "api", "engine"}
KEEP = 30
KEEP_PROMOTED = 10
MIN_AGE_DAYS = 2
# Per package and run: GITHUB_TOKEN is limited to 1000 requests an hour.
MAX_DELETIONS = 150
SHA = re.compile(r"(prod-)?[0-9a-f]{40}")
OVERLAYS = Path(__file__).resolve().parents[2] / "infra/k8s/app"
INDEX_TYPES = (
    "application/vnd.oci.image.index.v1+json, "
    "application/vnd.docker.distribution.manifest.list.v2+json, "
    "application/vnd.oci.image.manifest.v1+json, "
    "application/vnd.docker.distribution.manifest.v2+json"
)


def request(url, headers, method="GET"):
    req = urllib.request.Request(url, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as response:
        body = response.read()
    return json.loads(body) if body else None


def pinned_digests(package, overlays=OVERLAYS):
    """The digests the clusters' overlays pin for a package, never none once it is deployed."""
    pin = re.compile(rf"name: \S+/{re.escape(package)}\n\s+digest: (sha256:[0-9a-f]{{64}})\n")
    digests = {
        digest
        for overlay in overlays.glob("*/kustomization.yaml")
        for digest in pin.findall(overlay.read_text())
    }
    if not digests and package not in NOT_DEPLOYED:
        raise RuntimeError(f"no overlay under {overlays} pins {package}")
    return digests


def select(versions, commits, pinned, children_of, now):
    """Returns the versions to delete, oldest first.

    `commits` is origin/main, newest first; `pinned` is the digests the overlays
    pin; `children_of` maps a digest to the digests its manifest points at, and
    raises when it cannot be read.
    """
    missing = pinned - {v["digest"] for v in versions}
    if missing:
        raise RuntimeError(f"pinned but not in the registry: {sorted(missing)}")
    tagged = {tag for v in versions for tag in v["tags"]}
    if "latest" not in tagged:
        raise RuntimeError("no `latest` tag: refusing to select anything")
    keep_tags = set([c for c in commits if c in tagged][:KEEP])
    if not keep_tags:
        raise RuntimeError("no image belongs to a commit of main")
    keep_tags.update([f"prod-{c}" for c in commits if f"prod-{c}" in tagged][:KEEP_PROMOTED])
    cutoff = now - timedelta(days=MIN_AGE_DAYS)
    kept = {
        v["digest"]
        for v in versions
        if v["updated"] > cutoff
        or v["digest"] in pinned
        or any(t in keep_tags or not SHA.fullmatch(t) for t in v["tags"])
    }
    for digest in list(kept):
        kept.update(children_of(digest))
    return sorted(
        (v for v in versions if v["digest"] not in kept), key=lambda v: v["updated"]
    )


def clean(package, commits, owner, repo, token, delete):
    api = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    name = urllib.parse.quote(f"{repo}/{package}", safe="")
    base = f"https://api.github.com/users/{owner}/packages/container/{name}/versions"
    versions, page = [], 1
    try:
        batch = request(f"{base}?per_page=100&page=1", api)
    except urllib.error.HTTPError as error:
        if error.code != 404 or package not in NOT_DEPLOYED:
            raise
        print(f"{package}: not published yet")
        return
    while batch:
        versions += [
            {
                "id": v["id"],
                "digest": v["name"],
                "tags": v["metadata"]["container"]["tags"],
                "updated": datetime.fromisoformat(v["updated_at"].replace("Z", "+00:00")),
            }
            for v in batch
        ]
        page += 1
        batch = request(f"{base}?per_page=100&page={page}", api)

    basic = base64.b64encode(f"{owner}:{token}".encode()).decode()
    scope = f"repository:{owner}/{repo}/{package}:pull"
    pull = request(
        f"https://ghcr.io/token?service=ghcr.io&scope={scope}",
        {"Authorization": f"Basic {basic}"},
    )["token"]

    def children_of(digest):
        manifest = request(
            f"https://ghcr.io/v2/{owner}/{repo}/{package}/manifests/{digest}",
            {"Authorization": f"Bearer {pull}", "Accept": INDEX_TYPES},
        )
        return {m["digest"] for m in manifest.get("manifests", [])}

    pinned = pinned_digests(package)
    doomed = select(versions, commits, pinned, children_of, datetime.now(timezone.utc))
    tagged = sum(bool(v["tags"]) for v in doomed)
    print(f"{package}: {len(versions)} versions, {len(doomed)} to delete ({tagged} tagged), {len(pinned)} pinned")
    for v in doomed[:3] + doomed[-3:]:
        print(f"  {v['updated']:%Y-%m-%d} {v['digest'][:19]} {','.join(v['tags'])[:12]}")
    if not delete:
        return
    for v in doomed[:MAX_DELETIONS]:
        try:
            request(f"{base}/{v['id']}", api, "DELETE")
        except urllib.error.HTTPError as error:
            # 404: already gone. Anything else fails the job.
            if error.code != 404:
                raise
        time.sleep(1)  # GitHub's spacing for requests that write
    print(f"  deleted {min(len(doomed), MAX_DELETIONS)}")


def main():
    owner, repo = os.environ["GITHUB_REPOSITORY"].lower().split("/")
    commits = subprocess.check_output(
        ["git", "rev-list", "origin/main"], text=True
    ).split()
    delete = os.environ.get("DELETE") == "true"
    print("Deleting" if delete else "Dry run: nothing is deleted")
    for package in PACKAGES:
        clean(package, commits, owner, repo, os.environ["GITHUB_TOKEN"], delete)


if __name__ == "__main__":
    main()
