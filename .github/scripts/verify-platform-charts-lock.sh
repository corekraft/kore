#!/usr/bin/env bash
set -euo pipefail

readonly MAX_PARALLEL_CHARTS=8

: "${IDENTITY:?IDENTITY must name the signer identity}"
: "${ISSUER:?ISSUER must name the OIDC issuer}"
[ -f platform-charts.lock.json ] || {
  echo "platform-charts.lock.json is missing. Write the platform chart lock first." >&2
  exit 1
}

work="$(mktemp -d)"
started="$(date +%s)"
cleanup() {
  local status=$?
  trap - EXIT
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    now="$(date +%s)"
    [ "$now" -ge "$started" ] || now="$started"
    printf 'verify lock: %ss\n' "$((now - started))" >> "$GITHUB_STEP_SUMMARY"
  fi
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
mkdir -p "$work/logs" "$work/tuf"
jq -r '.entries[] | "\(.chart)@\(.digest)"' platform-charts.lock.json > "$work/refs"

warm_tuf="$work/tuf/warm"
mkdir -p "$warm_tuf"
if ! TUF_ROOT="$warm_tuf" mise exec -- cosign initialize > /dev/null 2>&1; then
  rm -rf "$warm_tuf"
  warm_tuf=""
fi

verify_one() {
  local ref="$1" tuf_root="$2"
  mkdir -p "$tuf_root"
  if [ -n "$warm_tuf" ]; then
    cp -a "$warm_tuf/." "$tuf_root/"
  fi
  TUF_ROOT="$tuf_root" mise exec -- cosign verify \
    --certificate-identity "$IDENTITY" \
    --certificate-oidc-issuer "$ISSUER" \
    "$ref" > /dev/null
}

names=()
pids=()
codes=()
while IFS= read -r ref; do
  [ -n "$ref" ] || continue
  chart="${ref%@*}"
  name="${chart##*/}"
  names+=("$name")
  verify_one "$ref" "$work/tuf/$name" > "$work/logs/$name.log" 2>&1 &
  pids+=("$!")
  if [ "${#pids[@]}" -ge "$MAX_PARALLEL_CHARTS" ]; then
    code=0
    wait "${pids[0]}" || code=$?
    codes+=("$code")
    pids=("${pids[@]:1}")
  fi
done < "$work/refs"

for pid in "${pids[@]}"; do
  code=0
  wait "$pid" || code=$?
  codes+=("$code")
done

failed=0
for index in "${!names[@]}"; do
  name="${names[$index]}"
  printf '=== %s ===\n' "$name" >&2
  cat "$work/logs/$name.log" >&2
  if [ "${codes[$index]}" -ne 0 ]; then
    echo "::error::chart $name failed" >&2
    failed=1
  fi
done
[ "$failed" -eq 0 ] || exit 1
