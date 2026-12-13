#!/usr/bin/env bash
set -euo pipefail

[ "$#" -eq 1 ] || { echo "usage: $0 <seed-file>" >&2; exit 2; }
seed_file="$1"
: "${MIRROR:?MIRROR is not set. Export the mirror repository, for example ghcr.io/corekraft/kore/mirror.}"
: "${TAG:?TAG is not set. Export the release tag, for example v1.2.3.}"
: "${IDENTITY:?IDENTITY is not set. Export the signer identity of the release workflow.}"
: "${ISSUER:?ISSUER is not set. Export the OIDC issuer of the release workflow.}"
: "${ENTRIES_DIR:?ENTRIES_DIR is not set. Export the directory that receives one entry file for each image.}"
here="$(dirname "$0")"
seed="$(cat "$seed_file")"
name="$(jq -r .name <<< "$seed")"

if [ "${MIRROR_IMAGE_BODY:-}" = "1" ]; then
  ref="$(jq -r .ref <<< "$seed")"
  digest="${ref##*@}"
  upstream="${ref%@*}"
  pulled="$(mise exec -- crane digest "$ref")"
  if [ "$pulled" != "$digest" ]; then
    echo "$name: upstream returned $pulled, catalog records $digest" >&2
    exit 1
  fi
  if [ "$(jq -r .provenance.signed <<< "$seed")" = "true" ]; then
    upstream_issuer="$(jq -r .provenance.issuer <<< "$seed")"
    upstream_identity="$(jq -r .provenance.identity <<< "$seed")"
    mise exec -- cosign verify \
      --certificate-identity "$upstream_identity" \
      --certificate-oidc-issuer "$upstream_issuer" \
      "$ref" > /dev/null
    provenance="$(jq -nc --arg i "$upstream_issuer" --arg d "$upstream_identity" '{result: "verified", issuer: $i, identity: $d}')"
  else
    echo "$name: upstream publishes no signature (unsigned-upstream)"
    provenance='{"result":"unsigned-upstream"}'
  fi
  CRANE="mise exec -- crane" "$here/link-mirror-package.sh" "$MIRROR/$name"
  mise exec -- crane copy "$ref" "$MIRROR/$name:$TAG"
  copied="$(mise exec -- crane digest "$MIRROR/$name:$TAG")"
  if [ "$copied" != "$digest" ]; then
    echo "$name: mirror digest $copied differs from upstream $digest" >&2
    exit 1
  fi
  mise exec -- cosign sign --yes "$MIRROR/$name@$digest"
  mise exec -- cosign verify \
    --certificate-identity "$IDENTITY" \
    --certificate-oidc-issuer "$ISSUER" \
    "$MIRROR/$name@$digest" > /dev/null
  jq -nc --arg name "$name" --arg upstream "$upstream" --arg digest "$digest" \
    --arg mirror "$MIRROR/$name@$digest" --argjson provenance "$provenance" --arg signer "$IDENTITY" \
    '{key: $name, value: {upstream: $upstream, upstreamDigest: $digest, mirror: $mirror, provenance: $provenance, signer: $signer}}' \
    > "$ENTRIES_DIR/$(basename "$seed_file").json"
  exit 0
fi

log="$(mktemp)"
started="$(date +%s)"

status=0
MIRROR_IMAGE_BODY=1 bash "$0" "$seed_file" > "$log" 2>&1 || status=$?
elapsed=$(($(date +%s) - started))
echo "::group::mirror $name (${elapsed}s)"
cat "$log"
echo "::endgroup::"
rm -f "$log"
if [ "$status" -ne 0 ]; then
  echo "::error::mirror failed for image $name after ${elapsed}s. Read its group above, fix the cause, and rerun the release job."
  echo "$name" > "$ENTRIES_DIR/$(basename "$seed_file").failed"
  exit 1
fi
echo "$name ${elapsed}s" > "$ENTRIES_DIR/$(basename "$seed_file").seconds"
