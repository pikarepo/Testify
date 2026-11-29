#!/usr/bin/env bash
set -euo pipefail

# Directory that contains the TSV batches and marker files
DIR="$(dirname "$0")/catalog-source/applied-physics"
cd "$DIR"

while true; do
  if [[ -f .generator-done ]]; then
    echo "[$(date)] .generator-done detected – starting validation"

    # Find newest .tsv file (adjust pattern if needed)
    TSV=$(ls -t *.tsv 2>/dev/null | head -n1)
    if [[ -z "$TSV" ]]; then
      echo "[$(date)] No TSV file found despite .generator-done – skipping"
      rm -f .generator-done
      continue
    fi

    ERRORS=""
    while IFS= read -r line; do
      IFS=$'\t' read -r -a fields <<< "$line"
      if (( ${#fields[@]} != 8 )); then
        ERRORS+=$(printf "Line error: expected 8 fields, got %d – %s\n" "${#fields[@]}" "$line")
        continue
      fi
      diff="${fields[6]}"
      type="${fields[7]}"
      [[ "$diff" =~ ^[EMD]$ ]] || ERRORS+="Invalid difficulty '$diff' in line: $line\n"
      [[ "$type" =~ ^[CSAN]$ ]] || ERRORS+="Invalid type '$type' in line: $line\n"
      [[ -n "${fields[0]}" ]] || ERRORS+="Empty prompt in line: $line\n"
    done < "$TSV"

    if [[ -z "$ERRORS" ]]; then
      echo "[$(date)] Validation succeeded – creating .review-approved"
      touch .review-approved
    else
      echo -e "[$(date)] Validation failed:\n$ERRORS" > review-errors.txt
      echo "[$(date)] See review-errors.txt for details"
    fi

    rm -f .generator-done
  fi
  sleep 5
done
