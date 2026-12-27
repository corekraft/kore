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
  [ "$(stat -c %a "$target")" = 400 ] &&
  jq -e '(keys | sort) == ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"]' "$target" >/dev/null; then
  pass "writes one 0400 JSON document with the two identity keys"
else
  fail "writes one 0400 JSON document with the two identity keys (exit $(cat "$work/rc"))"
fi

if cmp -s "$work/out" "$target"; then
  pass "prints the same JSON once on stdout, for a pipe to the kore command"
else
  fail "prints the same JSON once on stdout, for a pipe to the kore command"
fi

secret=$(jq -r .AWS_SECRET_ACCESS_KEY "$target" 2>/dev/null)
if ! grep -qF -- "$secret" "$work/err"; then
  pass "prints no value on stderr"
else
  fail "prints no value on stderr"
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

mkdir -p "$work/fakebin"
printf '#!/usr/bin/env bash\nexit 1\n' >"$work/fakebin/openssl"
chmod +x "$work/fakebin/openssl"
PATH="$work/fakebin:$PATH" bash "$helper" "$work/identity/broken.json" >"$work/out" 2>"$work/err"
if [ $? != 0 ] && [ ! -e "$work/identity/broken.json" ] &&
  grep -q "could not generate" "$work/err"; then
  pass "writes no file and names the failure when the key cannot be generated"
else
  fail "writes no file and names the failure when the key cannot be generated"
fi

run_helper "$work/identity/second.json"
if [ "$(jq -r .AWS_SECRET_ACCESS_KEY "$work/out")" != "$secret" ]; then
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
