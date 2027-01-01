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

## Writing a season

`season` is run by hand, once a year, on staging first: nothing starts it on a schedule, and the engine has no right to delete a season. What it does and refuses is in [the engine's page](./engine.md#making-a-season). These are staging's commands, the only cluster that runs this version.

1. Open the cluster, and read which seasons it holds. If the year is there, stop.

   ```bash
   export BTA_CLUSTER=staging
   infra/k8s/tunnel.sh up
   infra/k8s/k.sh kubectl -n v1 exec database-1 -c postgres -- psql -d btadb -c 'SELECT year FROM seasons'
   ```
2. Try it, with the engine's image the cluster runs. `--dry-run` writes and checks everything, then undoes it.

   ```bash
   season() {
     local image arguments
     image=$(infra/k8s/k.sh kubectl -n v1 get deploy engine -o jsonpath='{.spec.template.spec.containers[0].image}')
     [ -n "$image" ] || return 1
     arguments=$(printf '"%s", ' "$@")
     sed -e "s|image: .*|image: $image|" -e "s|ARGUMENTS|${arguments%, }|" infra/k8s/season-job.yaml |
       infra/k8s/k.sh kubectl create -f -
   }
   read_season() {
     until infra/k8s/k.sh kubectl -n v1 get job season -o jsonpath='{.status.conditions[*].type}' | grep -qE 'Complete|Failed'; do sleep 2; done
     infra/k8s/k.sh kubectl -n v1 logs job/season
     infra/k8s/k.sh kubectl -n v1 get job season
   }
   season 2026 --dry-run --committees 21,25,39,58,70,71,89,90,2A,2B && read_season
   ```

   `--committees` is for the first season only: the next ones keep its clubs. If the Job is refused because one exists, it is the last run's, still to read.
3. Once its report is read, and only then, delete the Job:

   ```bash
   infra/k8s/k.sh kubectl -n v1 delete job season
   ```
4. If the numbers are right, do steps 2 and 3 again without `--dry-run`. If the answer is lost, run it again: a year that is written is left as it is.
5. Check the rows of a first season, on a copy in a PostgreSQL 18 of this machine, here on port 5432. The copy holds what the API hides, such as the heights of minors: it is deleted at the end.

   ```bash
   (
     set -euo pipefail
     folder=$(mktemp -d)
     trap 'rm -rf "$folder"; dropdb -h localhost -U postgres --if-exists season_copy' EXIT
     infra/k8s/k.sh kubectl -n v1 exec database-1 -c postgres -- pg_dump --no-owner --no-acl btadb > "$folder/season.sql"
     dropdb -h localhost -U postgres --if-exists season_copy
     createdb -h localhost -U postgres season_copy
     psql -h localhost -U postgres -q -v ON_ERROR_STOP=1 season_copy < "$folder/season.sql"
     SEASON_DATABASE_URL=postgresql://postgres@localhost:5432/season_copy make check-season
   )
   infra/k8s/tunnel.sh down
   ```

   The checks compare the rows with what the program works out from the same clubs: run them from the commit that wrote the season.

**Staging's season** is 2026, for the 161 clubs of Bourgogne-Franche-Comté and Corse. Its national championships are made of the best first senior teams of these two leagues only, not of the thirteen.

**Cloudflare is not emptied** by this Job, which has none of the three settings `season` takes for it: staging serves no page of a season yet. They are added before one does, or visitors would keep the old pages.

## Playing a match again

The engine has set a match aside, after a fault it has shown to be that match's ([why, and how](./engine.md#a-match-that-cannot-go-on)). Sentry names it. The other matches go on. Never give it a score by hand, nor a forfeit: the next season cannot be made until it is played.

1. Read the fault in Sentry, correct it, and wait until the cluster runs the correction. Played again before, the match would meet the same fault and stay set aside.
2. Ask the engine to take it up, here match 4217 on staging:

   ```bash
   export BTA_CLUSTER=staging
   infra/k8s/tunnel.sh up
   infra/k8s/k.sh kubectl -n v1 exec deploy/engine -- python -m engine replay 4217
   ```

   It ends with "Match 4217 is played again.", or says why not: then the match has not changed. An engine that was given no database, as on staging today, refuses too. If it says that no engine took the match up, see that the engine is running, then ask again.
3. The match is live again, from where it was saved, and takes the time that was left of it. One that never started begins now, and is over at once if its time was three hours ago or more. Read its state until it is `finished`:

   ```bash
   infra/k8s/k.sh kubectl -n v1 exec database-1 -c postgres -- psql -d btadb -c 'SELECT status, home_score, away_score FROM matches WHERE id = 4217'
   infra/k8s/tunnel.sh down
   ```
