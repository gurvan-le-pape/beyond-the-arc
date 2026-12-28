#!/bin/sh
# Leaves the Prisma CLI alone in the package.json of the current folder, a copy of apps/api's.
# What the `migrate` image installs (docker/migrate/Dockerfile), and what is audited for it
# (scripts/ci/audit.sh). Then `npm install` and not `npm ci`, which refuses a list shorter
# than the lockfile: the versions are still the lockfile's.
set -eu
prisma=$(npm pkg get devDependencies.prisma)
npm pkg delete dependencies devDependencies
npm pkg set --json "dependencies.prisma=$prisma"
