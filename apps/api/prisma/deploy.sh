#!/bin/sh
# Brings the database DATABASE_URL names up to date: the migrations it does not have yet,
# then the rights of the two programs' roles. What the `migrate` image runs, from the folder
# above this one, and the tests of the database.
set -eu
node_modules/.bin/prisma migrate deploy
node_modules/.bin/prisma db execute --file prisma/rights.sql
