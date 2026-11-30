#!/usr/bin/env bash
# Run by the db-backup CronJob (db-backup.yaml), in the database's own image, so pg_dump
# is the server's version. The CX23's infra/ansible/roles/postgres_backup, in a pod:
#
# Dumps the whole database (pg_dump -Fc, zstd), encrypts the dump to the maintainer's
# age public key, and uploads it to R2 under daily/; on BACKUP_WEEKLY_ISODAY it is also
# copied under weekly/. Retention and deletion are the bucket's lifecycle and lock rules,
# not this script's (infra/terraform/cloudflare/r2.tf). The dump goes to a file before
# the upload so that a pg_dump that fails half-way is never uploaded as if it were
# complete.
#
# Success is the Job's: kube-state-metrics' kube_cronjob_status_last_successful_time is
# what the Grafana rule "Database Backup Missing" reads, and it fires after 26 hours.
set -euo pipefail

: "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_BUCKET:?}" "${BACKUP_WEEKLY_ISODAY:?}"
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${PGPASSWORD:?}"

start=$(date +%s)
name="btadb-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
work=$(mktemp -d /work/backup.XXXXXX)
trap 'rm -rf "$work"' EXIT

echo "dumping $PGDATABASE to $name"
nice -n 10 pg_dump -Fc -Z zstd:3 |
  nice -n 10 /tools/age -r "$BACKUP_AGE_RECIPIENT" -o "$work/$name"
size=$(stat -c %s "$work/$name")
echo "dump done: $size bytes in $(($(date +%s) - start)) s"

/tools/rclone copyto --retries 3 "$work/$name" "r2:$BACKUP_BUCKET/daily/$name"
echo "uploaded daily/$name"
if [ "$(date -u +%u)" = "$BACKUP_WEEKLY_ISODAY" ]; then
  /tools/rclone copyto --retries 3 "r2:$BACKUP_BUCKET/daily/$name" "r2:$BACKUP_BUCKET/weekly/$name"
  echo "copied to weekly/$name"
fi

echo "backup done in $(($(date +%s) - start)) s"
