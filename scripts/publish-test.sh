#!/usr/bin/env bash
# Guarded publish to `origin/test` (never main, never agent files).
# Runs local checks and then pushes ONLY the current branch tip to test if checks pass.
# Does NOT auto-stage files — you stage explicit non-agent paths yourself, review, then run this.
#
# Usage:
#   scripts/publish-test.sh              # default: push guard (full + conditional Android)
#   scripts/publish-test.sh --with-android  # force local Android build + push
#   scripts/publish-test.sh --full          # full web/api builds (no native android)
#   scripts/publish-test.sh --all           # full + local Android build + push
#   scripts/publish-test.sh --quick         # quick checks only (no builds, no android)
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
MODE="push"
for a in "$@"; do
  case "$a" in
    --with-android) MODE="android" ;;
    --full) MODE="full" ;;
    --all) MODE="all" ;;
    --quick) MODE="quick" ;;
    --push) MODE="push" ;;
    *) echo "Unknown arg: $a" >&2; exit 2 ;;
  esac
done

BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$BRANCH" != "test" ]; then
  echo "ERROR: publish-test runs only from the 'test' branch (current: $BRANCH). Never push to main." >&2
  exit 1
fi

# Enable local hooks (pre-push guard) for this repo.
git config core.hooksPath .githooks
echo "[publish-test] hooksPath=$(git config --get core.hooksPath)"

# Refuse to publish if agent-related paths are staged.
STAGED_AGENT=$(git diff --cached --name-only | grep -E '^(apps/agent-server/|packages/agent-protocol/|apps/api/modules/agent-bridge/|apps/api/middleware/agent-auth\.ts|apps/api/tests/agent-bridge\.test\.ts|packages/frontend/modules/agent/|apps/web/app/\(app\)/agent/|apps/web/app/admin/agents/|apps/web/components/admin/admin-agents\.tsx|apps/web/components/workspace/ai-drafts\.tsx|supabase/migrations/0035_agent_platform\.sql)' || true)
if [ -n "$STAGED_AGENT" ]; then
  echo "ERROR: agent-related files are staged. Unstage them before publishing non-agent code:" >&2
  echo "$STAGED_AGENT" >&2
  exit 1
fi

# For the default push guard, detect Android-affecting code vs origin/test.
if [ "$MODE" = "push" ]; then
  BASE=$(git merge-base HEAD origin/test 2>/dev/null || echo "")
  if [ -n "$BASE" ]; then
    FILES=$(git diff --name-only "$BASE"..HEAD 2>/dev/null || true)
  else
    FILES=$(git diff --name-only HEAD~1..HEAD 2>/dev/null || true)
  fi
  AFFECTING=$(echo "$FILES" | grep -vE '\.md$' | grep -E '^(apps/mobile/|packages/(frontend|shared|domain)/|bun\.lock$|package\.json$|\.github/workflows/android\.yml$)' || true)
  if [ -n "$AFFECTING" ]; then export MOBILE_CHANGED=1; else export MOBILE_CHANGED=0; fi
  echo "[publish-test] Android-affecting code: $([ "$MOBILE_CHANGED" = "1" ] && echo YES || echo no)"
fi

echo "[publish-test] local guard mode=$MODE"
bash scripts/local-check.sh "$MODE"

echo "[publish-test] pushing HEAD ($(git rev-parse --short HEAD)) to origin/test (no --force)"
git push origin test
echo "[publish-test] pushed. GitHub Android workflow is main-only; no Android build was triggered by this test push."
