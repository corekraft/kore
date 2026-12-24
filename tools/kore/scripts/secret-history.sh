#!/usr/bin/env bash
set -euo pipefail

base="${SCAN_PR_BASE_SHA:-}"
head="${SCAN_PR_HEAD_SHA:-}"
rules="$("$(dirname "${BASH_SOURCE[0]}")/secret-rules.sh")"

if [ -z "$base" ] && [ -z "$head" ]; then
  checked_out="$(git rev-parse HEAD)"
  echo "secret-history: full history of $checked_out" >&2
  exec trufflehog git file://. --branch "$checked_out" --no-verification --config="$rules" "$@"
fi

if [ -z "$base" ] || [ -z "$head" ]; then
  echo "secret-history: a pull request scan needs both SCAN_PR_BASE_SHA and SCAN_PR_HEAD_SHA; set both, or neither for a push or a local run" >&2
  exit 2
fi

if ! merge_base="$(git merge-base "$base" "$head")"; then
  echo "secret-history: no merge base between $base and $head; check out the pull request with fetch-depth: 0 so its history is present" >&2
  exit 2
fi

echo "secret-history: pull request commits $merge_base..$head" >&2
exec trufflehog git file://. --branch "$head" --since-commit "$merge_base" --no-verification --config="$rules" "$@"
