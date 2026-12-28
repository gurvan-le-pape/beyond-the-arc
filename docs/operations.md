# Operations

The procedures done by hand, each with its reason. What to do when an alert of the live site arrives is in [the runbook on `v0`](https://github.com/gurvan-le-pape/beyond-the-arc/blob/v0/docs/runbook.md); how a change deploys without anyone is in [`ci-cd.md`](./ci-cd.md#deploys).

Everything about production, its manifests, its backups and how to restore them, is on the branch `v0`: work from a checkout of it, `git worktree add ../bta-v0 v0`.

## Promoting a fix to `v0`

The branch `v0` is the released site, and production reads its manifests from it. It takes fixes only: an outage, a security hole, nothing new. `main` is where the next version is built.

A fix is a pull request to `v0`, from a branch cut from `v0`. GitHub accepts a `gate` earned by the same commit on a pull request to another branch, so merge only once the run of this one is green. Its checks are those of `v0`'s own `ci.yml`, and once it is merged `images` pushes the four images tagged `v0-<sha>`. No cluster takes that tag: staging takes a bare commit SHA, production `prod-<sha>`. So the fix reaches nobody until its images get the `prod-` tag, by hand. Staging never runs it, which leaves CI as its only test. A change under `infra/k8s` does not wait: production applies it within minutes of the merge.

1. The fix is merged and its run on `v0` is green: `gh run list --branch v0 --limit 1`.
2. Log in to GHCR with a token that has `write:packages`.
3. Tag the four images by digest:

   ```bash
   sha=<merge commit on v0>
   (
     set -euo pipefail
     prefix=ghcr.io/gurvan-le-pape/beyond-the-arc
     tagged=()
     for n in backend-migrate backend scheduler frontend; do
       digest=$(docker buildx imagetools inspect --format '{{json .Manifest.Digest}}' "$prefix/$n:v0-$sha" | tr -d '"')
       tagged+=("$n@$digest")
     done
     for image in "${tagged[@]}"; do
       docker buildx imagetools create --tag "$prefix/${image%%@*}:prod-$sha" "$prefix/$image"
     done
   )
   ```

   All four digests are read before anything is tagged: a missing image stops it with production unchanged. The migration's image comes first, so that production never takes new code without its schema. If it stops half way, run it again.
4. Production's Image Updater takes them within two minutes, the migration first. `https://beyondthearc.app/version.json` then names the commit.

**The images stay.** The Sunday cleanup (`scripts/ci/ghcr_cleanup.py`) reads the next version's images only, so none of the released site's is ever deleted.

**A fix that adds a migration** is tried by CI on the release before it, taken from `v0`'s last commit. If production is not on that commit, because a fix was merged and not promoted, name the one it runs, from the fix's branch:

```bash
released=<commit production serves>
prefix=ghcr.io/gurvan-le-pape/beyond-the-arc
docker build -f docker/backend/Dockerfile --target migrate -t migrate:fix .
scripts/ci/previous-release-check.sh migrate:fix "$prefix" "prod-$released"
```

**Going back** is a revert merged on `v0`, promoted the same way. A migration is not undone by it ([`ci-cd.md`](./ci-cd.md#deploys)).
