#!/usr/bin/env bash
set -euo pipefail

[ "$#" -eq 2 ] || { echo "usage: $0 <label> <start-epoch-seconds>" >&2; exit 2; }
printf -- '- %s: %ss\n' "$1" "$(($(date +%s) - $2))" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
