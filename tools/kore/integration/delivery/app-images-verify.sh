#!/usr/bin/env bash
set -euo pipefail

ISSUER="https://token.actions.githubusercontent.com"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
ERR="$TMP/err"
DIGEST=""
ref_base="$REGISTRY/${REPO,,}"
tag="$(tr -d '[:space:]' < "$APP/VERSION")_${SHA:0:12}"
TRANSIENT="Run all jobs of the workflow run again, only for a transient failure, such as a network or runner error."
NEW_COMMIT="Any other fix needs a new kore commit: move the proof state file aside, then run with that commit's 40-character SHA."
UNLISTED="${IDENTITY%@*}@$(printf '%040d' 0)"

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
  fail "could not read $1 from the registry. Fix: grant the verify job packages: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml. $TRANSIENT $NEW_COMMIT"
}

verify_signed() {
  local name names signed_refs=()
  mapfile -t names < <(jq -r '.[].name' "$APP/images.json")
  for name in "${names[@]}"; do
    local ref="$ref_base/$name"
    if ! lookup "$ref:$tag"; then
      fail "$name: the sign job succeeded but $ref:$tag is missing. Fix: correct the tag step of the sign job so that it applies the tag. $TRANSIENT $NEW_COMMIT"
    fi
    cosign_cmd verify --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$DIGEST" > /dev/null \
      || fail "$name: $ref@$DIGEST has no valid signature from $IDENTITY. Fix: correct the signing step of the sign job so that it signs each digest. A rerun cannot add a signature to an applied tag. $NEW_COMMIT"
    local type
    for type in urn:kore:eval-result:v1 urn:kore:flags-manifest:v1 urn:kore:migration-plan:v1; do
      cosign_cmd verify-attestation --type "$type" --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$DIGEST" > /dev/null \
        || fail "$name: $ref@$DIGEST has no $type attestation from $IDENTITY. Fix: correct the attestation step of the sign job so that it attests each digest. A rerun cannot add an attestation to an applied tag. $NEW_COMMIT"
    done
    echo "$name: $ref@$DIGEST is signed, with three attestations"
    signed_refs+=("$ref@$DIGEST")
  done
  for ref in "${signed_refs[@]}"; do
    refusal "$ref" "$UNLISTED"
  done
}

refusal() {
  local ref="$1" identity="$2"
  if cosign_cmd verify --certificate-identity "$identity" --certificate-oidc-issuer "$ISSUER" "$ref" > /dev/null 2> "$ERR"; then
    fail "$ref is accepted for $identity, but it must be refused. Fix: correct the signer identity that the verify job checks. $NEW_COMMIT"
  fi
  if ! grep -q 'no matching signatures\|none of the expected identities\|no matching CertificateIdentity found' "$ERR"; then
    cat "$ERR" >&2
    fail "$ref: cosign could not check it for $identity, so the refusal is unknown. Fix: correct the cause shown above. $TRANSIENT $NEW_COMMIT"
  fi
  echo "refused: $ref for identity $identity"
}

verify_app_signed() {
  if [[ -z "${APP_SIGNED_DIGEST:-}" ]]; then
    fail "app-signed: the app-signed job gave no digest, so its image has no signature to check. Fix: read the log of the app-signed job, then correct its build, push or sign step in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml. $TRANSIENT $NEW_COMMIT"
  fi
  if [[ -z "${APP_IDENTITY:-}" ]]; then
    fail "app-signed: APP_IDENTITY is empty, so the app image cannot be checked against its own workflow. Fix: correct APP_IDENTITY of the verify job in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml. $NEW_COMMIT"
  fi
  local app_ref="$ref_base/app-signed@$APP_SIGNED_DIGEST"
  cosign_cmd verify --certificate-identity "$APP_IDENTITY" --certificate-oidc-issuer "$ISSUER" "$app_ref" > /dev/null \
    || fail "app-signed: cosign did not verify $app_ref for $APP_IDENTITY (cause shown above). Fix: correct the cause shown above; if the signing step of the app-signed job did not sign its digest keylessly, correct that step. $TRANSIENT $NEW_COMMIT"
  refusal "$app_ref" "$IDENTITY"
}

verify_unsigned() {
  local name names jobs job_ids job_id job_log log candidates row ref digest
  mapfile -t names < <(jq -r '.[].name' "$APP/images.json")
  for name in "${names[@]}"; do
    if lookup "$ref_base/$name:$tag"; then
      fail "$name: $ref_base/$name:$tag resolves, but the sign job ended $NEEDS_RESULT; a version tag is applied only after signing, so this run is not a valid proof. Fix: do not rerun this job. $NEW_COMMIT"
    fi
  done
  if ! jobs="$(gh api "repos/$REPO/actions/runs/$RUN_ID/jobs" 2> "$ERR")"; then
    cat "$ERR" >&2
    fail "could not list the jobs of run $RUN_ID, so the digests the build pushed are unknown. Fix: grant the verify job actions: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml. $TRANSIENT $NEW_COMMIT"
  fi
  mapfile -t job_ids < <(jq -r '.jobs[] | select(.name != "verify" and .status == "completed" and .conclusion != "skipped") | .id' <<< "$jobs")
  log=""
  for job_id in "${job_ids[@]}"; do
    if ! job_log="$(gh api "repos/$REPO/actions/jobs/$job_id/logs" --allow-escape-sequences 2> "$ERR")"; then
      cat "$ERR" >&2
      fail "could not read the logs of run $RUN_ID, so the digests the build pushed are unknown. Fix: grant the verify job actions: read in tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml. $TRANSIENT $NEW_COMMIT"
    fi
    log="$log"$'\n'"$job_log"
  done
  candidates="$(grep -o '{"name":[^}]*}' <<< "$log" || true)"
  rows=()
  if [[ -n "$candidates" ]]; then
    mapfile -t rows < <(jq -r '"\(.name) \(.ref) \(.digest)"' <<< "$candidates")
  fi
  for name in "${names[@]}"; do
    local pushed=0 row_name
    for row in "${rows[@]}"; do
      read -r row_name _ _ <<< "$row"
      if [[ "$row_name" == "$name" ]]; then
        pushed=1
      fi
    done
    if [[ "$pushed" -eq 0 ]]; then
      fail "$name: the build pushed no digest for $name in run $RUN_ID, so no signature can be ruled out. Fix: correct the build step of the sign job so that it logs each digest it pushes. $TRANSIENT $NEW_COMMIT"
    fi
  done
  for row in "${rows[@]}"; do
    read -r name ref digest <<< "$row"
    if ! lookup "$ref@$digest"; then
      fail "$name: the build pushed $ref@$digest, but the registry does not have it. Fix: correct the push in the build step of the sign job so that the registry holds each digest it pushed. $TRANSIENT $NEW_COMMIT"
    fi
    if cosign_cmd verify --certificate-identity "$IDENTITY" --certificate-oidc-issuer "$ISSUER" "$ref@$digest" > /dev/null 2> "$ERR"; then
      fail "$name: $ref@$digest is signed, but the sign job ended $NEEDS_RESULT. Fix: correct the step that ended the sign job $NEEDS_RESULT. $NEW_COMMIT"
    fi
    if grep -q 'no signatures found' "$ERR"; then
      echo "$name: $ref@$digest has no signature, because the sign job did not reach signing"
    else
      cat "$ERR" >&2
      fail "$name: cosign could not check $ref@$digest, so its signature is unknown. Fix: correct the cause shown above. $TRANSIENT $NEW_COMMIT"
    fi
  done
}

if [[ "$NEEDS_RESULT" == "success" ]]; then
  verify_signed
  verify_app_signed
else
  verify_unsigned
fi
