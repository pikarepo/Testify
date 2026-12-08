#!/usr/bin/env bash
# Run the k6 suite with a profile and journey.
#
#   scripts/run.sh smoke guest
#   PROFILE=load JOURNEY=mixed TARGET_VUS=20 scripts/run.sh
#
# k6 >= 1.4 is required (native TypeScript support).
set -euo pipefail

cd "$(dirname "$0")/.."

PROFILE="${1:-${PROFILE:-smoke}}"
JOURNEY="${2:-${JOURNEY:-mixed}}"

mkdir -p reports data

if [ ! -f data/local.json ]; then
  cp data/local.example.json data/local.json
  echo "note: data/local.json was missing; copied placeholder data."
  echo "      Run \`bun run load:provision\` for real sessions before authenticated journeys."
fi

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 is not installed (need >= 1.4 for native TypeScript)." >&2
  echo "Install: https://grafana.com/docs/k6/latest/set-up/install-k6/" >&2
  exit 1
fi

ARGS=(-e "PROFILE=$PROFILE" -e "JOURNEY=$JOURNEY" -e "DATA_FILE=$PWD/data/local.json")

for name in K6_ENV API_BASE_URL WEB_BASE_URL ORIGIN READ_ONLY RATE_LIMIT_MODE REQUEST_TIMEOUT \
  THINK_TIME PACE_STUDENT QUESTIONS WEB_PATHS RATE MAX_VUS PREALLOCATED_VUS DURATION \
  TARGET_VUS CAPACITY_STEPS CAPACITY_STEP_HOLD MAX_VUS_CEILING ABORT_ON_FAIL \
  PRODUCTION_HOSTS ALLOW_PRODUCTION_WRITES ALLOW_TARGET_MISMATCH TEST_ID PROFILE JOURNEY; do
  value="${!name:-}"
  if [ -n "$value" ]; then
    ARGS+=(-e "$name=$value")
  fi
done

exec k6 run "${ARGS[@]}" main.ts
