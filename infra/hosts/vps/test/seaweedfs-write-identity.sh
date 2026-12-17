#!/usr/bin/env bash
set -uo pipefail

here=$(cd "$(dirname "$0")" && pwd)
helper="$here/../roles/seaweedfs/files/seaweedfs-write-identity.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

failed=0
pass() { echo "ok   $1"; }
fail() { echo "FAIL $1"; failed=1; }

run_helper() {
  bash "$helper" "$1" >"$work/out" 2>"$work/err"
  echo $? >"$work/rc"
}

target="$work/identity/write.json"
mkdir -p "$work/identity"
run_helper "$target"
if [ "$(cat "$work/rc")" = 0 ] &&
  [ "$(stat -c %a "$target")" = 600 ] &&
  jq -e '(keys | sort) == ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"]' "$target" >/dev/null; then
  pass "writes one 0600 JSON document with the two identity keys"
else
  fail "writes one 0600 JSON document with the two identity keys (exit $(cat "$work/rc"))"
fi

access=$(jq -r .AWS_ACCESS_KEY_ID "$target" 2>/dev/null)
secret=$(jq -r .AWS_SECRET_ACCESS_KEY "$target" 2>/dev/null)
if ! grep -qF -- "$access" "$work/out" "$work/err" &&
  ! grep -qF -- "$secret" "$work/out" "$work/err"; then
  pass "prints no value"
else
  fail "prints no value"
fi

before=$(sha256sum "$target" | cut -d' ' -f1)
run_helper "$target"
after=$(sha256sum "$target" | cut -d' ' -f1)
if [ "$(cat "$work/rc")" != 0 ] && [ "$before" = "$after" ] &&
  grep -q "already exists" "$work/err"; then
  pass "refuses to overwrite an existing file and leaves its bytes unchanged"
else
  fail "refuses to overwrite an existing file and leaves its bytes unchanged"
fi

run_helper "$work/missing/write.json"
if [ "$(cat "$work/rc")" != 0 ] && grep -q "$work/missing" "$work/err" &&
  [ ! -e "$work/missing/write.json" ]; then
  pass "refuses a missing directory and names it"
else
  fail "refuses a missing directory and names it"
fi

second="$work/identity/second.json"
run_helper "$second"
if [ "$(jq -r .AWS_SECRET_ACCESS_KEY "$second")" != "$secret" ]; then
  pass "each run makes a new secret key"
else
  fail "each run makes a new secret key"
fi

if [ "$(id -u)" != 0 ]; then
  owner=$(id -un)
  third="$work/identity/third.json"
  run_helper "$third"
  if grep -q "owned by $owner" "$work/err" &&
    ! grep -qF -- "$(jq -r .AWS_SECRET_ACCESS_KEY "$third")" "$work/err"; then
    pass "names the file owner on stderr when not root, and no value"
  else
    fail "names the file owner on stderr when not root, and no value"
  fi
else
  pass "names the file owner on stderr when not root (skipped: running as root)"
fi

exit "$failed"
