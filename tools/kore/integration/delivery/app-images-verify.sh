#!/usr/bin/env bash
set -euo pipefail

ISSUER="https://token.actions.githubusercontent.com"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
ERR="$TMP/err"
DIGEST=""
ref_base="$REGISTRY/${REPO,,}"
tag="$(tr -d '[:space:]' < "$APP/VERSION")_${SHA:0:12}"

fail() {
  printf 'app-images-verify: %s\n' "$*" >&2
  exit 1
}

cosign_cmd() {
  (cd "$PLATFORM" && mise exec -- cosign "$@")
}

lookup() {
  if DIGEST="$(docker buildx imagetools inspect "$1" --format '{{.Manifest.Digest}}' 2> "$ERR")"; then
    return 0
  fi
  if grep -qi 'not found\|manifest unknown' "$ERR"; then
    return 1
  fi
  cat "$ERR" >&2
  fail "could not read $1 from the registry; check the registry login and that the job holds packages: read, then rerun this job"
}

verify_signed() {
  local name names
  mapfile -t names < <(jq -r '.[].name' "$APP/images.json")
  for name in "${names[@]}"; do
    local ref="$ref_base/$name"
    if ! lookup "$ref:$tag"; then
      fail "$name: the sign job succeeded but $ref:$tag is missing"
    fi
    cosign_cmd verify --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$DIGEST" > /dev/null \
      || fail "$name: $ref@$DIGEST has no valid signature from $IDENTITY"
    local type
    for type in urn:kore:eval-result:v1 urn:kore:flags-manifest:v1 urn:kore:migration-plan:v1; do
      cosign_cmd verify-attestation --type "$type" --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$DIGEST" > /dev/null \
        || fail "$name: $ref@$DIGEST has no $type attestation from $IDENTITY"
    done
    echo "$name: $ref@$DIGEST is signed, with three attestations"
  done
}

verify_unsigned() {
  local name names log candidates row ref digest
  mapfile -t names < <(jq -r '.[].name' "$APP/images.json")
  for name in "${names[@]}"; do
    if lookup "$ref_base/$name:$tag"; then
      fail "$name: $ref_base/$name:$tag resolves, but the sign job ended $NEEDS_RESULT; a version tag is applied only after signing, so this run is not a valid proof"
    fi
  done
  if ! log="$(gh run view "$RUN_ID" --repo "$REPO" --log 2> "$ERR")"; then
    cat "$ERR" >&2
    fail "could not read the log of run $RUN_ID, so the digests the build pushed are unknown; rerun this job"
  fi
  candidates="$(grep -o '{"name":[^}]*}' <<< "$log" || true)"
  if [[ -z "$candidates" ]]; then
    echo "no digest was pushed by the build of run $RUN_ID, so there is no digest to check for a signature"
    return 0
  fi
  mapfile -t rows < <(jq -r '"\(.name) \(.ref) \(.digest)"' <<< "$candidates")
  for row in "${rows[@]}"; do
    read -r name ref digest <<< "$row"
    if ! lookup "$ref@$digest"; then
      fail "$name: the build pushed $ref@$digest, but the registry does not have it"
    fi
    if cosign_cmd verify --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$digest" > /dev/null 2> "$ERR"; then
      fail "$name: $ref@$digest is signed, but the sign job ended $NEEDS_RESULT"
    fi
    if grep -q 'no matching signatures' "$ERR"; then
      echo "$name: $ref@$digest has no signature, because the sign job did not reach signing"
    else
      cat "$ERR" >&2
      fail "$name: cosign could not check $ref@$digest, so its signature is unknown; read the error above, then rerun this job"
    fi
  done
}

if [[ "$NEEDS_RESULT" == "success" ]]; then
  verify_signed
else
  verify_unsigned
fi
