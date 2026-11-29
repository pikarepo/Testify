#!/usr/bin/env bash
set -e

# Path to the directory that holds markers and TSV files
DIR="$(dirname "$0")/catalog-source/applied-physics"
cd "$DIR"

while true; do
  if [[ -f .review-approved ]]; then
    echo "[$(date)] Review approved marker found – running status and build steps"
    # Show current progress (optional)
    bun ../../bank-status.ts || echo "bank-status failed"
    # Build the catalog JSON files
    bun ../../build-catalog-bank.ts || echo "build-catalog-bank failed"
    # Signal completion
    touch .build-complete
    echo "[$(date)] Build complete – .build-complete created"
    # Clean up for the next cycle
    rm -f .review-approved
  fi
  sleep 5
done
