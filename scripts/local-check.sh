#!/usr/bin/env bash
# Local pre-push guard (runs on this PC). Keeps GitHub minutes for the cheap `main`
# CI and keeps Android off GitHub for `test` (test Android build is local).
# Usage:
#   scripts/local-check.sh quick    # biome + typecheck + unit tests + migration verify (hook default)
#   scripts/local-check.sh full     # quick + integration tests + API/web/mobile builds
#   scripts/local-check.sh android  # quick + local Android release build + apksigner check
#   scripts/local-check.sh all      # full + android
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:-quick}"
echo "[local-check] mode=$MODE cwd=$(pwd)"

run_biome() {
  # Biome on tracked + modified staged/unstaged files to stay fast and avoid agent dirs.
  local files
  files=$( (git diff --name-only --diff-filter=ACMR; git diff --cached --name-only --diff-filter=ACMR) | grep -E '\\.(ts|tsx|js|jsx|json|css)$' | grep -vE '^(apps/agent-server/|packages/agent-protocol/|apps/api/modules/agent-bridge/|apps/api/middleware/agent-auth.ts|packages/frontend/modules/agent/|apps/web/app/\\(app\\)/agent/|apps/web/app/admin/agents/|apps/web/components/admin/admin-agents.tsx|apps/web/components/workspace/ai-drafts.tsx|supabase/migrations/0035_agent_platform.sql)' | sort -u || true)
  if [ -z "$files" ]; then echo "[local-check] biome: no changed source files"; return 0; fi
  echo "[local-check] biome check ($(echo "$files" | wc -l | tr -d ' ') files)"
  # shellcheck disable=SC2086
  bunx biome check $files
}

run_quick() {
  run_biome
  echo "[local-check] typecheck (api+frontend+mobile)"
  bun run --cwd apps/api typecheck
  bun run --cwd packages/frontend typecheck
  bun run --cwd apps/mobile typecheck
  echo "[local-check] unit tests (no integration)"
  bun test --path-ignore-patterns='*.integration.test.ts'
  echo "[local-check] migration verify"
  bun run migrations:verify
}

run_full() {
  run_quick
  echo "[local-check] web lint"
  bun run --cwd apps/web lint
  echo "[local-check] build api"
  bun run build:api
  echo "[local-check] build web"
  API_ORIGIN="${API_ORIGIN:-http://127.0.0.1:8000}" NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-https://go-quiz.duckdns.org}" bun run build:web
  echo "[local-check] mobile export (JS bundle, no native Gradle)"
  bun run --cwd apps/mobile export:android
  echo "[local-check] full checks passed (no integration DB tests, no native Android Gradle)."
}

run_android() {
  run_quick
  bash scripts/android-build-local.sh ${STRICT_SIGNING:+--strict-signing}
}

case "$MODE" in
  quick) run_quick ;;
  full)  run_full ;;
  android) run_android ;;
  all)   run_full; bash scripts/android-build-local.sh ${STRICT_SIGNING:+--strict-signing} ;;
  *) echo "Usage: scripts/local-check.sh quick|full|android|all" >&2; exit 2 ;;
esac
echo "[local-check] PASS ($MODE)"
