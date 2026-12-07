#!/usr/bin/env bash
# Extract a dev/test Postgres database plus its private storage objects.
#
#   SOURCE_DATABASE_URL=... [SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...] \
#     [PG_BIN=/path/to/postgres/bin] [OUT_DIR=...] bash extract.sh
#
# Output (git-ignored): schema.sql, data.sql, auth-users.sql (when present),
# MANIFEST.json, MANIFEST.sha256, storage/.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${SOURCE_DATABASE_URL:-${SUPABASE_DB_URL:-}}"
OUT="${OUT_DIR:-$HERE/out}"
PG_BIN="${PG_BIN:-}"
PSQL="${PSQL_BIN:-${PG_BIN:+$PG_BIN/}psql}"
PG_DUMP="${PG_DUMP_BIN:-${PG_BIN:+$PG_BIN/}pg_dump}"
BUCKET="${SUPABASE_BUCKET:-chapter-content}"
MAX_USERS="${MAX_SOURCE_USERS:-100}"

fail() { echo "ERROR: $*" >&2; exit 1; }

[ -n "$SRC" ] || fail "set SOURCE_DATABASE_URL (or SUPABASE_DB_URL); refusing to guess a target"
command -v "$PSQL" >/dev/null 2>&1 || fail "psql not found (set PG_BIN to the Postgres bin directory)"
command -v "$PG_DUMP" >/dev/null 2>&1 || fail "pg_dump not found (set PG_BIN)"

echo "Step A — source identity"
DB_NAME="$("$PSQL" "$SRC" -Atc 'select current_database()')"
DB_VERSION="$("$PSQL" "$SRC" -Atc 'select version()' | cut -c1-70)"
printf '  database: %s\n  version:  %s\n' "$DB_NAME" "$DB_VERSION"

USER_COUNT=0
if [ "$("$PSQL" "$SRC" -Atc "select to_regclass('auth.users') is not null")" = "t" ]; then
  USER_COUNT="$("$PSQL" "$SRC" -Atc 'select count(*) from auth.users')"
  printf '  auth.users: %s\n' "$USER_COUNT"
  if [ "$USER_COUNT" -gt "$MAX_USERS" ] && [ "${ALLOW_LARGE_SOURCE:-0}" != "1" ]; then
    fail "auth.users has $USER_COUNT rows (limit $MAX_USERS). This looks like production; refusing to extract."
  fi
fi
printf '  profiles:  %s\n' "$("$PSQL" "$SRC" -Atc 'select count(*) from public.profiles' 2>/dev/null || echo n/a)"

echo "Step B — dumping"
rm -rf "$OUT"
mkdir -p "$OUT/storage"

"$PG_DUMP" "$SRC" --schema-only --no-owner --no-privileges \
  --exclude-schema=auth --exclude-schema=storage --exclude-schema=supabase_migrations \
  --file "$OUT/schema.sql"
"$PG_DUMP" "$SRC" --data-only --no-owner --no-privileges --schema=public \
  --exclude-table-data=public.schema_migrations --column-inserts --file "$OUT/data.sql"

if [ "$("$PSQL" "$SRC" -Atc "select to_regclass('auth.users') is not null")" = "t" ]; then
  "$PG_DUMP" "$SRC" --data-only --no-owner --no-privileges --table=auth.users \
    --column-inserts --file "$OUT/auth-users.sql"
  echo "  auth-users.sql written (restore needs an auth schema)"
fi

TABLES="$("$PSQL" "$SRC" -Atc "select tablename from pg_tables where schemaname='public' and tablename <> 'schema_migrations' order by 1")"
{
  printf '{\n  "database": "%s",\n  "extractedAt": "%s",\n  "tables": {' \
    "$DB_NAME" "$(date -u +%FT%TZ)"
  first=1
  for table in $TABLES; do
    count="$("$PSQL" "$SRC" -Atc "select count(*) from public.\"$table\"")"
    if [ "$first" = "1" ]; then first=0; else printf ','; fi
    printf '\n    "%s": %s' "$table" "$count"
  done
  printf '\n  }\n'
} > "$OUT/MANIFEST.json"

if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SERVICE_ROLE_KEY:-${SUPABASE_SECRET_KEY:-}}" ]; then
  bun "$HERE/copy-storage.ts" "$OUT/storage" "$BUCKET" > "$OUT/storage-manifest.json"
  echo "  storage copied: $(find "$OUT/storage" -type f | wc -l) files"
else
  printf '{"skipped":true,"reason":"SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not set"}\n' \
    > "$OUT/storage-manifest.json"
  echo "  storage skipped (no Supabase Storage credentials)"
fi

printf ',\n  "storage": ' >> "$OUT/MANIFEST.json"
cat "$OUT/storage-manifest.json" >> "$OUT/MANIFEST.json"
printf '\n}\n' >> "$OUT/MANIFEST.json"

if find "$OUT/storage" -type f | grep -q .; then
  (cd "$OUT/storage" && find . -type f -print0 | sort -z | xargs -0 sha256sum) \
    > "$OUT/MANIFEST.sha256"
fi

echo "Step B — complete"
ls -lh "$OUT" | awk 'NR>1 {print "  "$9" "$5}'
echo "  tables: $(echo "$TABLES" | wc -w)"
