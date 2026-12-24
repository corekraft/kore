#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
rules="$root/tools/image-secret-scan/rules.yaml"

if [ ! -f "$rules" ]; then
  echo "The secret scan has no rule file at $rules, so nothing is scanned. Restore it with git checkout -- tools/image-secret-scan/rules.yaml, then rerun the scan." >&2
  exit 2
fi

printf '%s\n' "$rules"
