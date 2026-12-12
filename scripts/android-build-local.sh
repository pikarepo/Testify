#!/usr/bin/env bash
# Local-PC Android release/testing build (replaces GitHub Android builds for `test`).
# GitHub only builds Android from `main` (see .github/workflows/android.yml). For the
# `test` branch, build + verify the APK here before publishing.
#
# Usage: scripts/android-build-local.sh [--strict-signing]
#   --strict-signing  fail unless a release keystore is configured AND the APK signer
#                     matches it (default via STRICT_SIGNING=1). Without it, a missing
#                     keystore only warns (local test APK will be debug-signed).
# Env (optional): ANDROID_HOME / ANDROID_SDK_ROOT, ANDROID_KEYSTORE_PATH,
#   ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD,
#   ANDROID_VERSION_CODE (default: seconds since epoch-ish monotonic fallback from app.json).
# Signing env may also live in apps/mobile/.env.local (git-ignored, never commit).
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"
STRICT="${STRICT_SIGNING:-0}"
for a in "$@"; do [ "$a" = "--strict-signing" ] && STRICT=1; done

# Load local-only env (not committed) if present.
for f in apps/mobile/.env.local apps/mobile/.env.build.local "$HOME/.config/goquiz/android-build.env"; do
  if [ -f "$f" ]; then set -a; . "$f"; set +a; fi
done

echo "[android-local] java: $(java -version 2>&1 | head -1 || echo MISSING)"
command -v java >/dev/null || { echo "ERROR: JDK 17+ not on PATH (install temurin-17 or use JAVA_HOME)." >&2; exit 1; }

# Detect Android SDK.
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
for cand in "$HOME/Android/Sdk" "$HOME/Android/sdk" /usr/lib/android-sdk /opt/android-sdk /usr/local/lib/android/sdk; do
  [ -n "$SDK" ] && break
  [ -d "$cand/build-tools" ] && SDK="$cand"
done
if [ -z "$SDK" ] || [ ! -d "$SDK/build-tools" ]; then
  echo "ERROR: Android SDK not found (no ANDROID_HOME and none of ~/Android/Sdk, /usr/lib/android-sdk, /opt/android-sdk)." >&2
  echo "Install cmdline-tools + platform/build-tools 36, or point ANDROID_HOME at an SDK. Local-PC build only — GitHub is main-only for Android." >&2
  exit 1
fi
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"
export PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$PATH"

APKSIGNER=$(ls -d "$SDK"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1 || true)
echo "[android-local] SDK=$SDK apksigner=${APKSIGNER:-missing}"

# API URL is baked into the JS bundle; source apps/mobile/.env if exported env is empty.
if [ -z "${EXPO_PUBLIC_API_URL:-}" ] && [ -f apps/mobile/.env ]; then
  EXPO_PUBLIC_API_URL=$(grep -E '^EXPO_PUBLIC_API_URL=' apps/mobile/.env | tail -1 | cut -d= -f2- || true)
  export EXPO_PUBLIC_API_URL
fi
[ -n "${EXPO_PUBLIC_API_URL:-}" ] || { echo "ERROR: EXPO_PUBLIC_API_URL unset (shell/env or apps/mobile/.env)." >&2; exit 1; }
echo "[android-local] EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL"
# A localhost URL in a release APK means "this phone" - login can never work.
# Fail closed in strict mode so a stray dev shell value cannot ship again.
case "$EXPO_PUBLIC_API_URL" in
  *localhost*|*127.0.0.1*)
    if [ "$STRICT" = "1" ]; then
      echo "ERROR: EXPO_PUBLIC_API_URL points at localhost/127.0.0.1. Set the production URL explicitly, e.g. EXPO_PUBLIC_API_URL=https://go-quiz.duckdns.org/api" >&2
      exit 1
    fi
    echo "WARNING: EXPO_PUBLIC_API_URL points at localhost - this APK can only talk to a server on this PC." >&2
    ;;
esac

HAS_KS=0
if [ -n "${ANDROID_KEYSTORE_PATH:-}" ] && [ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ] && [ -n "${ANDROID_KEY_ALIAS:-}" ] && [ -n "${ANDROID_KEY_PASSWORD:-}" ]; then
  HAS_KS=1
else
  echo "WARNING: release keystore env incomplete — APK will be debug-signed (local test only, NOT updatable, Play Protect warns)." >&2
  echo "         Set ANDROID_KEYSTORE_PATH + ANDROID_KEYSTORE_PASSWORD + ANDROID_KEY_ALIAS + ANDROID_KEY_PASSWORD in apps/mobile/.env.local (see docs/android-release.md)." >&2
fi
if [ "$STRICT" = "1" ] && [ "$HAS_KS" != "1" ]; then
  echo "ERROR: --strict-signing requires a configured release keystore." >&2; exit 1
fi
# Android versionCode is a 32-bit int (max 2100000000). Keep the date-based value small.
export ANDROID_VERSION_CODE="${ANDROID_VERSION_CODE:-$(( $(date +%s) % 1000000000 + 1000000 ))}"

bun install --frozen-lockfile
(cd apps/mobile && bunx expo prebuild --platform android --no-install)
# Gradle runs in a subshell, so re-source every env file here. The signing
# block reads System.getenv() at configuration time; without this the release
# signingConfig gets null passwords and fails with "Value is null".
for f in apps/mobile/.env.local apps/mobile/.env.build.local "$HOME/.config/goquiz/android-build.env"; do
  if [ -f "$f" ]; then set -a; . "$f"; set +a; fi
done
export EXPO_PUBLIC_API_URL ANDROID_VERSION_CODE
[ -n "${ANDROID_KEYSTORE_PATH:-}" ] && export ANDROID_KEYSTORE_PATH
[ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ] && export ANDROID_KEYSTORE_PASSWORD
[ -n "${ANDROID_KEY_ALIAS:-}" ] && export ANDROID_KEY_ALIAS
[ -n "${ANDROID_KEY_PASSWORD:-}" ] && export ANDROID_KEY_PASSWORD
(cd apps/mobile/android && ./gradlew assembleRelease --no-daemon)
APK=$(ls apps/mobile/android/app/build/outputs/apk/release/*.apk | head -1)
echo "[android-local] APK: $APK"
[ -n "$APKSIGNER" ] && "$APKSIGNER" verify --print-certs "$APK" || echo "WARNING: apksigner unavailable, signer unverified." >&2

# Fingerprint check: handles apksigner 37 plain-hex and older colon formats.
CERT_OUTPUT=$([ -n "$APKSIGNER" ] && "$APKSIGNER" verify --print-certs "$APK" || true)
ACTUAL=$(echo "$CERT_OUTPUT" | grep -i 'SHA-256 digest' | head -1 | tr -d ':' | grep -oiE '[0-9A-F]{64}' | head -1 | tr '[:lower:]' '[:upper:]' || true)
DEBUG_FP='FAC61745DC0903786FB9EE89A0EE0AAB7D1BC311947F7AEDFACB2F8F8C8A3DAF'
echo "[android-local] signer SHA-256: ${ACTUAL:-unparsed}"
if [ "$ACTUAL" = "$DEBUG_FP" ]; then
  echo "WARNING: APK is DEBUG-signed (local test only; updates will require uninstall)." >&2
  [ "$STRICT" = "1" ] && exit 1 || true
elif [ "$HAS_KS" = "1" ] && [ -n "$ACTUAL" ]; then
  EXPECTED=$(keytool -list -v -keystore "$ANDROID_KEYSTORE_PATH" -storepass "$ANDROID_KEYSTORE_PASSWORD" -alias "$ANDROID_KEY_ALIAS" 2>/dev/null | grep -i 'SHA256:' | head -1 | tr -d ':' | grep -oiE '[0-9A-F]{64}' | head -1 | tr '[:lower:]' '[:upper:]' || true)
  echo "[android-local] keystore SHA-256: $EXPECTED"
  if [ -n "$EXPECTED" ] && [ "$ACTUAL" != "$EXPECTED" ]; then echo "ERROR: signer mismatch vs keystore." >&2; exit 1; fi
fi
echo "[android-local] OK: $APK (versionCode=${ANDROID_VERSION_CODE})"
