#!/usr/bin/env bash
set -euo pipefail

[ "$#" -eq 2 ] || { echo "usage: $0 <label> <start-epoch-seconds>" >&2; exit 2; }
label="$1"
start="$2"
[ -n "${GITHUB_STEP_SUMMARY:-}" ] || exit 0
case "$start" in
  ''|*[!0-9]*)
    echo "start time '$start' is not epoch seconds" >&2
    exit 2
    ;;
esac
now="$(date +%s)"
[ "$now" -ge "$start" ] || now="$start"
printf '%s: %ss\n' "$label" "$((now - start))" >> "$GITHUB_STEP_SUMMARY"
