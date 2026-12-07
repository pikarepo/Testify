#!/usr/bin/env bash
# Verify a restore against MANIFEST.json and MANIFEST.sha256.
#
#   DATABASE_URL=... [PG_BIN=...] [OUT_DIR=...] bash verify.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${OUT_DIR:-$HERE/out}"
TARGET="${DATABASE_URL:-}"
PG_BIN="${PG_BIN:-}"
PSQL="${PSQL_BIN:-${PG_BIN:+$PG_BIN/}psql}"

fail() { echo "FAIL: $*" >&2; exit 1; }

[ -n "$TARGET" ] || fail "DATABASE_URL is required"
[ -f "$OUT/MANIFEST.json" ] || fail "missing $OUT/MANIFEST.json"
command -v "$PSQL" >/dev/null 2>&1 || fail "psql not found (set PG_BIN)"

echo "Verifying $("$PSQL" "$TARGET" -Atc 'select current_database()')"

failures=0
checked=0
while IFS=$'\t' read -r table expected; do
  [ -n "$table" ] || continue
  actual="$("$PSQL" "$TARGET" -Atc "select count(*) from public.\"$table\"" 2>/dev/null || echo missing)"
  checked=$((checked + 1))
  if [ "$actual" = "$expected" ]; then
    printf '  ok   %-40s %s\n' "$table" "$actual"
  else
    printf '  FAIL %-40s expected %s, got %s\n' "$table" "$expected" "$actual"
    failures=$((failures + 1))
  fi
done < <(bun "$HERE/manifest-tables.ts" "$OUT/MANIFEST.json")

[ "$checked" -gt 0 ] || fail "manifest contains no tables; nothing was verified"

if [ -f "$OUT/MANIFEST.sha256" ]; then
  if (cd "$OUT/storage" && sha256sum -c ../MANIFEST.sha256 >/dev/null 2>&1); then
    echo "  ok   storage checksums ($(wc -l < "$OUT/MANIFEST.sha256") files)"
  else
    echo "  FAIL storage checksums"
    (cd "$OUT/storage" && sha256sum -c ../MANIFEST.sha256) || true
    failures=$((failures + 1))
  fi
else
  echo "  skip storage checksums (no MANIFEST.sha256)"
fi

if [ "$failures" -gt 0 ]; then
  fail "$failures of $checked table check(s) failed"
fi
echo "Verification passed"
