#!/usr/bin/env bash
# Post-migration API smoke test. Start the API, apply migrations, then run this.
#
# Environment:
#   API_BASE_URL   default http://localhost:8000
#   AUTH_TOKEN     optional bearer token for authenticated checks
#   EMAIL/PASSWORD optional Supabase password-grant credentials (when enabled)
#   SUPABASE_URL / SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY)
#                  needed only when acquiring a token from EMAIL/PASSWORD
#
# Secrets are never printed. Skipped checks never fail the run.
set -uo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:8000}"
API_BASE_URL="${API_BASE_URL%/}"

AUTH_TOKEN="${AUTH_TOKEN:-}"
EMAIL="${EMAIL:-}"
PASSWORD="${PASSWORD:-}"

# Valid UUID that cannot be a real active midterm in a test database.
FORGED_MIDTERM_ID="deadbeef-dead-4bee-8bad-f00dcafebabe"
CONTENT_ID="00000000-0000-0000-0000-000000000000"

PASSES=0
FAILURES=0
SKIPS=0

pass() { PASSES=$((PASSES + 1)); printf 'PASS  %s\n' "$1"; }
fail() { FAILURES=$((FAILURES + 1)); printf 'FAIL  %s\n' "$1"; }
skip() { SKIPS=$((SKIPS + 1)); printf 'SKIP  %s\n' "$1"; }
warn() { printf 'WARN  %s\n' "$1"; }

summary() {
  printf '\nSummary: %d passed, %d failed, %d skipped\n' "$PASSES" "$FAILURES" "$SKIPS"
  ((FAILURES == 0))
}

command -v curl >/dev/null 2>&1 || { printf 'FAIL  curl is required\n'; exit 1; }

SMOKE_TMP="$(mktemp -d "${TMPDIR:-/tmp}/post-migration-smoke.XXXXXX")" || exit 1
trap 'rm -rf "$SMOKE_TMP"' EXIT

HAVE_JQ=0
command -v jq >/dev/null 2>&1 && HAVE_JQ=1

# --retry is always used; --retry-connrefused is added only when supported.
RETRY_ARGS=(--retry 3 --retry-delay 1)
if curl --help all 2>/dev/null | grep -q -- '--retry-connrefused' ||
   curl --help 2>/dev/null | grep -q -- '--retry-connrefused'; then
  RETRY_ARGS+=(--retry-connrefused)
fi

# http_status URL OUTPUT [curl args...] -> prints HTTP status (000 on curl error)
http_status() {
  local url="$1" output="$2"
  shift 2
  local code
  code=$(curl --silent --show-error --connect-timeout 5 --max-time 30 \
    "${RETRY_ARGS[@]}" --output "$output" --write-out '%{http_code}' \
    "$@" "$url" 2>"$SMOKE_TMP/curl.err") || code="000"
  [[ -n "$code" ]] || code="000"
  printf '%s' "$code"
}

# Same request with the bearer token when one is available.
auth_status() {
  if [[ -n "$AUTH_TOKEN" ]]; then
    http_status "$1" "$2" -H "Authorization: Bearer $AUTH_TOKEN"
  else
    http_status "$1" "$2"
  fi
}

json_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//$'\n'/\\n}"
  value="${value//$'\r'/\\r}"
  value="${value//$'\t'/\\t}"
  printf '%s' "$value"
}

# Returns 0 and sets AUTH_TOKEN when EMAIL/PASSWORD can produce a session.
acquire_token() {
  [[ -n "$EMAIL" && -n "$PASSWORD" ]] || return 1
  local supabase_url="${SUPABASE_URL:-}"
  supabase_url="${supabase_url%/}"
  local api_key="${SUPABASE_ANON_KEY:-${SUPABASE_PUBLISHABLE_KEY:-}}"
  if [[ -z "$supabase_url" || -z "$api_key" ]]; then
    warn 'EMAIL/PASSWORD given but Supabase URL or anon key is missing'
    return 1
  fi

  local payload out code token=""
  if ((HAVE_JQ)); then
    payload=$(jq -nc --arg email "$EMAIL" --arg password "$PASSWORD" \
      '{email: $email, password: $password}') || return 1
  else
    payload=$(printf '{"email":"%s","password":"%s"}' \
      "$(json_escape "$EMAIL")" "$(json_escape "$PASSWORD")")
  fi

  out="$SMOKE_TMP/login.json"
  code=$(curl --silent --show-error --connect-timeout 5 --max-time 30 \
    "${RETRY_ARGS[@]}" -X POST -H "apikey: $api_key" \
    -H 'Content-Type: application/json' --data "$payload" \
    --output "$out" --write-out '%{http_code}' \
    "$supabase_url/auth/v1/token?grant_type=password" \
    2>"$SMOKE_TMP/login.err") || code="000"
  [[ "$code" == "200" ]] || return 1

  if ((HAVE_JQ)); then
    token=$(jq -r '.access_token // empty' "$out" 2>/dev/null | head -n1)
  else
    token=$(sed -n 's/.*"access_token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' \
      "$out" | head -n1)
  fi
  [[ -n "$token" ]] || return 1
  AUTH_TOKEN="$token"
  return 0
}

role_of_token() {
  local out="$SMOKE_TMP/me.json" code
  code=$(auth_status "$API_BASE_URL/api/auth/me" "$out")
  [[ "$code" == "200" ]] || return 0
  if ((HAVE_JQ)); then
    jq -r '.data.role // empty' "$out" 2>/dev/null | head -n1
  else
    sed -n 's/.*"role"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$out" | head -n1
  fi
}

# True when grading fields appear anywhere in the JSON response.
has_answer_fields() {
  local file="$1"
  if ((HAVE_JQ)); then
    jq -e '[.. | objects | keys[]]
      | map(select(. == "correctOption" or . == "expectedAnswer" or . == "answerHint"))
      | length > 0' "$file" >/dev/null 2>&1
  else
    grep -Eq '"(correctOption|expectedAnswer|answerHint)"[[:space:]]*:' "$file"
  fi
}

progress_current_midterm() {
  local file="$1"
  if ((HAVE_JQ)); then
    jq -r '.data.currentMidtermId // empty' "$file" 2>/dev/null | head -n1
  else
    sed -n 's/.*"currentMidtermId"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' \
      "$file" | head -n1
  fi
}

printf 'Post-migration API smoke test\n\n'

# Unauthenticated download must be rejected by auth, not masked as a 404.
code=$(http_status "$API_BASE_URL/api/catalog/content/$CONTENT_ID/download" \
  "$SMOKE_TMP/download.json")
if [[ "$code" == "401" ]]; then
  pass 'unauthenticated catalog download returns 401'
else
  fail "unauthenticated catalog download returned $code (expected 401)"
fi

code=$(http_status "$API_BASE_URL/health" "$SMOKE_TMP/health.json")
if [[ "$code" == "200" ]]; then
  pass 'GET /health returns 200'
else
  fail "GET /health returned $code (expected 200)"
fi

if [[ -z "$AUTH_TOKEN" && -n "$EMAIL" && -n "$PASSWORD" ]]; then
  if acquire_token; then
    printf 'INFO  bearer token acquired from EMAIL/PASSWORD\n'
  else
    warn 'could not obtain a token from EMAIL/PASSWORD'
    AUTH_TOKEN=""
  fi
fi

if [[ -z "$AUTH_TOKEN" ]]; then
  skip 'blueprint answer stripping (no token)'
  skip 'practice questions (no token)'
  skip 'forged midterm scope (no token)'
  skip 'question list answer stripping (no token)'
  summary
  exit $?
fi

# Blueprint: answers must never be part of the student-facing payload.
code=$(auth_status "$API_BASE_URL/api/quiz/blueprint?types=scenario" \
  "$SMOKE_TMP/blueprint.json")
if [[ "$code" != "200" ]]; then
  fail "blueprint returned $code (expected 200)"
elif ((HAVE_JQ)) && ! jq empty "$SMOKE_TMP/blueprint.json" >/dev/null 2>&1; then
  fail 'blueprint returned invalid JSON'
elif has_answer_fields "$SMOKE_TMP/blueprint.json"; then
  fail 'blueprint exposed correctOption/expectedAnswer/answerHint'
else
  pass 'blueprint returns 200 with no answer fields'
fi

code=$(auth_status "$API_BASE_URL/api/quiz/practice?types=scenario&count=5" \
  "$SMOKE_TMP/practice.json")
if [[ "$code" == "200" ]]; then
  pass 'practice returns 200 with types=scenario&count=5'
else
  fail "practice returned $code (expected 200)"
fi

# Forged midterm: server-derived currentMidtermId must not match the forgery.
code=$(auth_status \
  "$API_BASE_URL/api/analytics/me/progress?midtermId=$FORGED_MIDTERM_ID" \
  "$SMOKE_TMP/progress.json")
if [[ "$code" != "200" ]]; then
  fail "progress returned $code with forged midtermId (expected 200)"
else
  current_midterm=$(progress_current_midterm "$SMOKE_TMP/progress.json")
  if [[ -z "$current_midterm" ]]; then
    skip 'forged midterm scope (no currentMidtermId in response)'
  elif [[ "$current_midterm" == "$FORGED_MIDTERM_ID" ]]; then
    fail 'forged midtermId was honored as currentMidtermId'
  else
    pass 'forged midtermId was not honored'
  fi
fi

# Question list: admins keep grading fields; everyone else must not see them.
code=$(auth_status "$API_BASE_URL/api/catalog/questions?types=conceptual" \
  "$SMOKE_TMP/questions.json")
if [[ "$code" != "200" ]]; then
  fail "question list returned $code (expected 200)"
else
  pass 'question list returns 200 with types=conceptual'
  role=$(role_of_token)
  if [[ "$role" == "admin" ]]; then
    skip 'question list answer stripping (admin token keeps grading fields)'
  elif [[ -z "$role" ]]; then
    skip 'question list answer stripping (role unavailable)'
  elif has_answer_fields "$SMOKE_TMP/questions.json"; then
    fail 'non-admin question list exposed answer fields'
  else
    pass 'non-admin question list strips answer fields'
  fi
fi

summary
exit $?
