#!/usr/bin/env bash
# Restore an extraction into a SCRATCH database. Refuses names that do not look
# like a local restore/test target unless FORCE_RESTORE=1.
#
#   DATABASE_URL=postgresql://localhost:5432/testify_restore_test \
#     [PG_BIN=...] [OUT_DIR=...] [STORAGE_ROOT=...] bash restore.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${OUT_DIR:-$HERE/out}"
TARGET="${DATABASE_URL:-}"
PG_BIN="${PG_BIN:-}"
PSQL="${PSQL_BIN:-${PG_BIN:+$PG_BIN/}psql}"

fail() { echo "ERROR: $*" >&2; exit 1; }

[ -n "$TARGET" ] || fail "DATABASE_URL is required"
command -v "$PSQL" >/dev/null 2>&1 || fail "psql not found (set PG_BIN)"
[ -f "$OUT/schema.sql" ] || fail "missing $OUT/schema.sql; run extract.sh first"
[ -f "$OUT/data.sql" ] || fail "missing $OUT/data.sql"

DB_NAME="$("$PSQL" "$TARGET" -Atc 'select current_database()')"
if ! echo "$DB_NAME" | grep -Eqi '(restore|test|scratch)'; then
  [ "${FORCE_RESTORE:-0}" = "1" ] || fail "refusing to restore into '$DB_NAME'; name must contain restore/test/scratch or set FORCE_RESTORE=1"
fi
echo "Restoring into: $DB_NAME"

"$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -c 'drop schema if exists public cascade; create schema public;'

# A newer pg_dump may emit settings the target server does not know (for
# example transaction_timeout from PG17 restored into PG16). Strip those
# session settings; they do not affect the public schema.
SCHEMA_COMPAT="$(mktemp)"
trap 'rm -f "$SCHEMA_COMPAT"' EXIT
grep -vE '^SET (transaction_timeout|default_toast_compression)' "$OUT/schema.sql" > "$SCHEMA_COMPAT"
"$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -f "$SCHEMA_COMPAT"

# The Better Auth user trigger creates profiles. During a restore the profile
# rows are already in data.sql, so running the trigger would collide on the PK.
"$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -c \
  'alter table if exists public."user" disable trigger on_better_auth_user_created'
"$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -f "$OUT/data.sql"
"$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -c \
  'alter table if exists public."user" enable trigger on_better_auth_user_created'

if [ -f "$OUT/auth-users.sql" ]; then
  if [ "$("$PSQL" "$TARGET" -Atc "select to_regclass('auth.users') is not null")" = "t" ]; then
    "$PSQL" "$TARGET" -v ON_ERROR_STOP=1 -f "$OUT/auth-users.sql"
  else
    echo "WARN: auth-users.sql skipped (target has no auth.users table)"
  fi
fi

if [ -n "${STORAGE_ROOT:-}" ] && find "$OUT/storage" -type f | grep -q .; then
  mkdir -p "$STORAGE_ROOT"
  cp -a "$OUT/storage/." "$STORAGE_ROOT/"
  echo "Storage copied into $STORAGE_ROOT"
fi

echo "Restore complete"
