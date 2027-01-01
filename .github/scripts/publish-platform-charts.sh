#!/usr/bin/env bash
set -euo pipefail

readonly MAX_PARALLEL_CHARTS=8

[ "$#" -eq 1 ] || { echo "usage: $0 <tag|main>" >&2; exit 2; }
mode="$1"
case "$mode" in
  tag|main) ;;
  *) echo "mode must be tag or main, not $mode" >&2; exit 2 ;;
esac

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${CHARTS:?CHARTS must name the chart repository}"
: "${IDENTITY:?IDENTITY must name the signer identity}"
: "${ISSUER:?ISSUER must name the OIDC issuer}"
[ -f packaged.ndjson ] || {
  echo "packaged.ndjson is missing. Run .github/scripts/package-platform-charts.sh first." >&2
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
    printf 'publish charts: %ss\n' "$((now - started))" >> "$GITHUB_STEP_SUMMARY"
  fi
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
mkdir -p "$work/logs" "$work/entries" "$work/push" "$work/tuf"
rm -f entries.ndjson

warm_tuf="$work/tuf/warm"
mkdir -p "$warm_tuf"
if ! TUF_ROOT="$warm_tuf" mise exec -- cosign initialize > /dev/null 2>&1; then
  rm -rf "$warm_tuf"
  warm_tuf=""
fi

publish_one() {
  local name="$1" version="$2" file="$3"
  local digest push_log="$work/push/$1.log"
  local tuf_root="$work/tuf/$name"
  mkdir -p "$tuf_root"
  if [ -n "$warm_tuf" ]; then
    cp -a "$warm_tuf/." "$tuf_root/"
  fi
  CRANE="mise exec -- crane" "$script_dir/link-mirror-package.sh" "$CHARTS/$name"
  if digest="$(mise exec -- crane digest "$CHARTS/$name:$version" 2> /dev/null)"; then
    echo "$name $version already published as $digest; not pushing again"
  else
    mise exec -- helm push "packaged/$file" "oci://$CHARTS" 2>&1 | tee "$push_log"
    digest="$(sed -n 's/^Digest: //p' "$push_log" | tail -n 1)"
    [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "$name: helm push reported no digest" >&2; exit 1; }
    [ "$(mise exec -- crane digest "$CHARTS/$name:$version")" = "$digest" ] || {
      echo "$name $version already published with a different digest" >&2
      exit 1
    }
  fi
  if [ "$mode" = tag ]; then
    TUF_ROOT="$tuf_root" mise exec -- cosign sign --yes "$CHARTS/$name@$digest"
    TUF_ROOT="$tuf_root" mise exec -- cosign verify \
      --certificate-identity "$IDENTITY" \
      --certificate-oidc-issuer "$ISSUER" \
      "$CHARTS/$name@$digest" > /dev/null
  else
    if ! TUF_ROOT="$tuf_root" mise exec -- cosign verify \
      --certificate-identity "$IDENTITY" \
      --certificate-oidc-issuer "$ISSUER" \
      "$CHARTS/$name@$digest" > /dev/null 2>&1; then
      TUF_ROOT="$tuf_root" mise exec -- cosign sign --yes "$CHARTS/$name@$digest"
    fi
  fi
  jq -nc --arg name "$name" --arg chart "$CHARTS/$name" --arg version "$version" \
    --arg digest "$digest" --arg signer "$IDENTITY" \
    '{key: $name, value: {chart: $chart, version: $version, digest: $digest, signer: $signer}}' \
    > "$work/entries/$name.json"
}

names=()
pids=()
codes=()
while IFS= read -r row; do
  [ -n "$row" ] || continue
  name="$(jq -r .name <<< "$row")"
  version="$(jq -r .version <<< "$row")"
  file="$(jq -r .file <<< "$row")"
  names+=("$name")
  publish_one "$name" "$version" "$file" > "$work/logs/$name.log" 2>&1 &
  pids+=("$!")
  if [ "${#pids[@]}" -ge "$MAX_PARALLEL_CHARTS" ]; then
    code=0
    wait "${pids[0]}" || code=$?
    codes+=("$code")
    pids=("${pids[@]:1}")
  fi
done < packaged.ndjson
[ "${#names[@]}" -gt 0 ] || { echo "packaged.ndjson has no charts" >&2; exit 1; }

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
for index in "${!names[@]}"; do
  name="${names[$index]}"
  if [ "${codes[$index]}" -eq 0 ] && [ ! -f "$work/entries/$name.json" ]; then
    echo "::error::chart $name failed: the entry file is missing" >&2
    failed=1
  fi
done
[ "$failed" -eq 0 ] || exit 1

: > entries.ndjson
for index in "${!names[@]}"; do
  name="${names[$index]}"
  cat "$work/entries/$name.json" >> entries.ndjson
done
