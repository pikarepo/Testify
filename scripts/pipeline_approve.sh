#!/usr/bin/env bash
# reviewer for the Applied Physics bank: validates candidate TSV lines
# usage: bash scripts/pipeline_approve.sh [factory.tsv]
set -euo pipefail

PROJECT_ROOT="${PROJECT_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
SOURCE="$PROJECT_ROOT/scripts/catalog-source/applied-physics"
MARKER_GEN="$SOURCE/.generator-done"
MARKER_APP="$SOURCE/.review-approved"
ERROR_FILE="$SOURCE/.review-errors"

log() { echo "[reviewer $(date +%T)] $*"; }

# clear previous markers so a new run is undecided
rm -f "$MARKER_APP" "$ERROR_FILE"

# read the file(s) the reviewer was handed (a single file for this demo)
FILE="${1:-$SOURCE/demo-dc.tsv}"
[[ -f "$FILE" ]] || { log "no file specified and demo-dc.tsv absent"; exit 1; }

bad=0
while IFS= read -r line; do
  [[ -z "$line" || "$line" == \#* ]] && continue
  n=$(echo "$line" | awk -F'\t' '{print NF}')
  [[ "$n" -ne 8 ]] && { log "bad field count ($n) on line: $(head -c 60 <<<"$line")"; ((bad++)); continue; }
done < "$FILE"

if (( bad == 0 )); then
  log "rows look valid on a quick check; writing review-approved"
  touch "$MARKER_APP"
else
  log "$bad bad rows; writing review-errors, no approved marker"
  echo "[ERROR] $bad malformed lines found in $FILE" > "$ERROR_FILE"
fi
