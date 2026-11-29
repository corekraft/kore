#!/usr/bin/env bash
# The git-history pass of `mise run scan-secrets` (TruffleHog). It scans only the
# commits the checkout is about to land, never every branch on origin: a stale
# branch with a flagged commit must not fail every pull request (ADR 0197).
#
# A pull request scans the commits between its merge base with the base branch
# and its head, so a commit that exists only on another branch is never read.
# Any other checkout, a push to main or a local run, scans the full history of
# the commit it has checked out.
#
# The pull request commit ids come from the environment, set by check.yml only
# for a pull request: SCAN_PR_BASE_SHA and SCAN_PR_HEAD_SHA. Remaining arguments
# go to trufflehog unchanged.
#
# Usage: secret-history.sh [trufflehog git flags...]
set -euo pipefail

base="${SCAN_PR_BASE_SHA:-}"
head="${SCAN_PR_HEAD_SHA:-}"

if [ -z "$base" ] && [ -z "$head" ]; then
  checked_out="$(git rev-parse HEAD)"
  echo "secret-history: full history of $checked_out" >&2
  exec trufflehog git file://. --branch "$checked_out" "$@"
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
exec trufflehog git file://. --branch "$head" --since-commit "$merge_base" "$@"
