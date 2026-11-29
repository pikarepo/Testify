#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
exec bun scripts/bank-status.ts "${1:---remaining}" 2>&1 | sed 's/^[ \t]*//' || true
