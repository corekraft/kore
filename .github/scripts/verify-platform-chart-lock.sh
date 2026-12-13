#!/usr/bin/env bash
set -euo pipefail

read -r -a cosign <<< "${COSIGN:-mise exec -- cosign}"

if [ "${1:-}" = "--one" ]; then
  name="$2"
  ref="$3"
  exec > "$LOCK_WORK/$name.log" 2>&1
  trap 'status=$?; [ "$status" -eq 0 ] || touch "$LOCK_WORK/$name.failed"' EXIT
  "${cosign[@]}" verify \
    --certificate-identity "$IDENTITY" \
    --certificate-oidc-issuer "$ISSUER" \
    "$ref" > /dev/null
  exit 0
fi

[ "$#" -eq 1 ] || { echo "usage: $0 <lock>" >&2; exit 2; }
lock="$1"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
jobs="${CHART_JOBS:-15}"

LOCK_WORK="$(mktemp -d)"
export LOCK_WORK
trap 'rm -rf "$LOCK_WORK"' EXIT

names=()
while IFS= read -r name; do
  names+=("$name")
done < <(jq -r '.entries | keys_unsorted[]' "$lock")

status=0
jq -j '.entries | to_entries[] | "\(.key)\u0000\(.value.chart)@\(.value.digest)\u0000"' "$lock" \
  | xargs -0 -n 2 -P "$jobs" "$here/verify-platform-chart-lock.sh" --one || status=$?

failed=()
for name in "${names[@]}"; do
  echo "::group::$name"
  cat "$LOCK_WORK/$name.log" 2> /dev/null || echo "$name: no log; the check did not start"
  echo "::endgroup::"
  if [ -e "$LOCK_WORK/$name.failed" ] || [ ! -e "$LOCK_WORK/$name.log" ]; then
    failed+=("$name")
    echo "::error title=Chart $name failed::The lock entry of $name does not verify against the signer. Read its log group above, fix the cause and run the release job again."
  fi
done

if [ "${#failed[@]}" -gt 0 ] || [ "$status" -ne 0 ]; then
  echo "${#failed[@]} lock entries failed: ${failed[*]:-none named; xargs exited $status}" >&2
  exit 1
fi
