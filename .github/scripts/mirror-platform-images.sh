#!/usr/bin/env bash
set -euo pipefail

: "${MIRROR:?MIRROR is not set. Export the mirror repository, for example ghcr.io/corekraft/kore/mirror.}"
: "${TAG:?TAG is not set. Export the release tag, for example v1.2.3.}"
: "${IDENTITY:?IDENTITY is not set. Export the signer identity of the release workflow.}"
: "${ISSUER:?ISSUER is not set. Export the OIDC issuer of the release workflow.}"
seeds_catalog="${SEEDS_CATALOG:-infra/catalog/seeds.yaml}"
approved_catalog="${APPROVED_CATALOG:-infra/catalog/approved-images.yaml}"
lock_file="${LOCK_FILE:-platform-images.lock.json}"
parallel="${MIRROR_PARALLEL:-8}"
case "$parallel" in
  '' | *[!0-9]* | 0) echo "MIRROR_PARALLEL is $parallel. Set it to a whole number of at least 1." >&2; exit 2 ;;
esac
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
started="$(date +%s)"

jq -c '.seeds[] | {ref: .image, name: .catalogImage, provenance: .evidence.provenance}' "$seeds_catalog" > "$work/approved.ndjson"
jq -c '.images[] | {ref: .image, name: .name, provenance: .evidence.provenance}' "$approved_catalog" >> "$work/approved.ndjson"
[ -s "$work/approved.ndjson" ] || { echo "no approved platform images" >&2; exit 1; }
repeated="$(jq -r .name "$work/approved.ndjson" | sort | uniq -d)"
[ -z "$repeated" ] || { echo "duplicate mirror name: $repeated" >&2; exit 1; }

mkdir "$work/seeds" "$work/entries"
split -l 1 -d -a 4 "$work/approved.ndjson" "$work/seeds/seed-"
count="$(find "$work/seeds" -type f | wc -l | tr -d ' ')"
echo "mirroring $count approved platform images, $parallel at a time"

status=0
export ENTRIES_DIR="$work/entries"
find "$work/seeds" -type f | sort | xargs -n 1 -P "$parallel" "$here/mirror-platform-image.sh" || status=$?

elapsed=$(($(date +%s) - started))
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Platform image mirror"
    echo "- $count images, $parallel in parallel, ${elapsed}s for the whole step"
    if [ -n "$(find "$work/entries" -name '*.seconds' -print -quit)" ]; then
      echo "- slowest image: $(cat "$work"/entries/*.seconds | sort -t ' ' -k2 -rn | head -n 1)"
    fi
  } >> "$GITHUB_STEP_SUMMARY"
fi

if [ "$status" -ne 0 ]; then
  failed="$(cat "$work"/entries/*.failed 2> /dev/null | sort | tr '\n' ' ' || true)"
  echo "::error::mirror failed for: ${failed:-an image that left no name (xargs status $status)}. Read the group of each named image above."
  exit 1
fi

produced="$(find "$work/entries" -name '*.json' | wc -l | tr -d ' ')"
[ "$produced" -eq "$count" ] || { echo "mirror wrote $produced entries for $count images. Rerun the release job." >&2; exit 1; }

cat "$work"/entries/seed-*.json \
  | jq -s --arg signer "$IDENTITY" '{version: 1, authorizedSigners: [$signer], entries: from_entries}' \
  > "$lock_file"
cat "$lock_file"
