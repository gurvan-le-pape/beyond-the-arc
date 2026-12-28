#!/usr/bin/env bash
# The migrations of apps/api, in the one order that works (docs/ci-cd.md, "Migrations"):
#
#   make migration NAME=add_clubs    an empty one, whose SQL is then written by hand
#   make migration                   tries them all, then reads the schema file back
#   scripts/migration.sh --check     the same for CI, where a stale schema file fails
#
# Trying them happens in a database of its own, made then dropped on the server that
# DATABASE_URL names: the local stack's by default, and never one that is not local.
set -euo pipefail

cd "$(dirname "$0")/../apps/api"
url="${DATABASE_URL:-postgresql://postgres@localhost:5432/beyond_the_arc}"
export CHECKPOINT_DISABLE=1

# The server's address, put together again from the parts that were checked. Nothing after
# `?`: a host named there would win over the one before it.
server=$(node -e '
  const { protocol, username, password, hostname, port, search, hash } = new URL(process.argv[1]);
  const local = ["localhost", "127.0.0.1", "[::1]", "database"].includes(hostname);
  if (!/^postgres(ql)?:$/.test(protocol) || !local || search || hash) process.exit(1);
  console.log("postgresql://" + username + ":" + password + "@" + hostname + ":" + (port || 5432));' "$url" 2> /dev/null) || {
  # Without the address, which may hold a password.
  echo "migration.sh: DATABASE_URL is not the local database. Nothing was run." >&2
  exit 2
}

if [ $# -gt 0 ] && [ "$1" != --check ]; then
  [ $# -eq 1 ] && [[ "$1" =~ ^[a-z][a-z0-9_]*$ ]] || {
    echo "migration.sh: a name is lower case letters, digits and _, not $*" >&2
    exit 2
  }
  folder="prisma/migrations/$(date -u +%Y%m%d%H%M%S)_$1"
  mkdir "$folder"
  printf "SET lock_timeout = '5s';\n\nBEGIN;\n\nCOMMIT;\n" > "$folder/migration.sql"
  echo "Write apps/api/$folder/migration.sql, every CHECK with a name, then: make migration"
  exit 0
fi

migrations=(prisma/migrations/*/)
migrations=("${migrations[@]/%/migration.sql}")

# prisma <server or scratch> <argument>...: its output only if it fails.
scratch="migration_check_$$"
prisma() {
  local database=postgres output
  [ "$1" = server ] || database="$scratch"
  shift
  output=$(DATABASE_URL="$server/$database" node_modules/.bin/prisma "$@" 2>&1) || {
    echo "$output" >&2
    return 1
  }
}
work=$(mktemp -d)
cleanup() {
  prisma server db execute --file "$work/drop.sql" || true
  rm -rf "$work"
}
echo "DROP DATABASE IF EXISTS $scratch WITH (FORCE);" > "$work/drop.sql"
trap cleanup EXIT

# Its rules, and those left out, are in apps/api/.squawk.toml.
node_modules/.bin/squawk "${migrations[@]}"

prisma scratch migrate deploy || {
  # Between BEGIN and COMMIT, Prisma reports only that the transaction is aborted.
  echo "migration.sh: PostgreSQL's log names the statement at fault: make logs ARGS=database" >&2
  exit 1
}

# A broken CHECK is known by its name alone, and the ones PostgreSQL gives say no rule.
cat > "$work/names.sql" << 'SQL'
DO $$
DECLARE unnamed text;
BEGIN
  SELECT string_agg(conrelid::regclass || '.' || conname, ', ') INTO unnamed
  FROM pg_constraint
  WHERE contype = 'c' AND connamespace::regnamespace::text NOT IN ('pg_catalog', 'information_schema')
    AND conname ~ '_check[0-9]*$';
  IF unnamed IS NOT NULL THEN
    RAISE EXCEPTION 'name each CHECK after its rule, not %', unnamed;
  END IF;
END $$;
SQL
prisma scratch db execute --file "$work/names.sql"

cp prisma/schema.prisma "$work/schema.prisma"
prisma scratch db pull --schema "$work/schema.prisma"
# Prisma leaves out the comment at the top.
header="// Read back from the migrations by \`make migration\`, never written by hand (docs/ci-cd.md)."
sed -i -e '/^\/\/ /d' -e "1i $header" "$work/schema.prisma"
if [ "${1:-}" != --check ]; then
  cp "$work/schema.prisma" prisma/schema.prisma
elif ! diff -u prisma/schema.prisma "$work/schema.prisma"; then
  echo "migration.sh: prisma/schema.prisma is not what the migrations make. Run: make migration" >&2
  exit 1
fi
prisma scratch migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code --script
echo "${#migrations[@]} migrations applied to an empty database, and the schema file says the same."
