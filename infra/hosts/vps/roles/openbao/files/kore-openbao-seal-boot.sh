#!/bin/sh
set -eu
umask 077

TOKEN_FILE=${KORE_OPENBAO_TOKEN_FILE:-/etc/kore/openbao/kv-read-token}
KEY_FILE=${KORE_OPENBAO_KEY_FILE:-/run/kore/openbao/static-seal.key}
PART_FILE=$KEY_FILE.part
OPENBAO_ADDR=${KORE_OPENBAO_ADDR:-http://127.0.0.1:8200}
UNSEAL_TIMEOUT=${KORE_OPENBAO_UNSEAL_TIMEOUT:-600}
seal_status_answered=no

fail() {
  printf 'openbao-seal-boot failed at %s: %s\n' "$1" "$2" >&2
  exit 1
}

remove_key() {
  rm -f "$PART_FILE" "$KEY_FILE" || {
    printf 'openbao-seal-boot could not remove the key file at %s. It holds the root key. Remove it by hand now.\n' "$KEY_FILE" >&2
    exit 1
  }
}

openbao_unsealed() {
  seal_status=$(curl -sS -m 5 "$OPENBAO_ADDR/v1/sys/seal-status" 2>/dev/null) || return 1
  seal_status_answered=yes
  printf '%s' "$seal_status" | grep -Eq '"sealed" *: *false'
}

if [ "${KORE_OPENBAO_FLAG:-off}" != on ]; then
  printf '{"status":"skipped"}\n'
  exit 0
fi

if [ -z "${KORE_OPENBAO_KV_URL:-}" ]; then
  fail settings "The key store address is not set. Set KORE_OPENBAO_KV_URL for the unit, then start it again. Nothing was read or written."
fi

if ! meta=$(stat -c '%a %u' "$TOKEN_FILE" 2>/dev/null); then
  fail token-file "No read token file at $TOKEN_FILE. Nothing was read or written, and OpenBao stays sealed. The owner places the token there by hand, then start the unit again."
fi
mode=${meta%% *}
owner=${meta#* }
if [ "$mode" != 400 ] || [ "$owner" != "$(id -u)" ]; then
  fail token-file "The read token file at $TOKEN_FILE must be mode 0400 and owned by the user that runs the unit, which is root on the host. Nothing was read or written, and OpenBao stays sealed. Fix the file by hand, then start the unit again."
fi

KEY_DIR=$(dirname "$KEY_FILE")
if ! mkdir -p -m 700 "$KEY_DIR"; then
  fail key-directory "$KEY_DIR could not be made. Nothing was written, and OpenBao stays sealed. Check the directory, then start the unit again."
fi
filesystem=$(stat -f -c %T "$KEY_DIR")
if [ "$filesystem" != tmpfs ]; then
  fail key-directory "$KEY_DIR is on $filesystem, not tmpfs, so the key would rest on disk. Nothing was written, and OpenBao stays sealed. Mount $KEY_DIR as tmpfs, then start the unit again."
fi

LOCK_FILE=$KEY_DIR/static-seal.lock
if ! : >>"$LOCK_FILE" 2>/dev/null; then
  fail lock "$LOCK_FILE could not be opened. Nothing was read or written, and OpenBao stays sealed. Check the permissions of $KEY_DIR, then start the unit again."
fi
exec 9<"$LOCK_FILE"
if ! flock -n 9; then
  fail lock "Another openbao-seal-boot run holds the lock at $LOCK_FILE. Nothing was read or written, and OpenBao stays sealed. Wait for that run to end, then start the unit again."
fi
remove_key

trap remove_key EXIT
trap 'exit 1' HUP INT TERM

rc=0
status=$({ printf 'header = "Authorization: Bearer '; tr -d '\n\r' < "$TOKEN_FILE"; printf '"\n'; } | curl -sS -m 10 -K - -o "$PART_FILE" -w '%{http_code}' "$KORE_OPENBAO_KV_URL" 2>/dev/null) || rc=$?
if [ "$rc" -ne 0 ]; then
  case "$rc" in
    7) cause="the connection was refused or unreachable" ;;
    28) cause="the read timed out" ;;
    *) cause="curl exit $rc" ;;
  esac
  fail key-store "The key store did not answer ($cause). Nothing was written, and OpenBao stays sealed. Check that the host reaches the key store at KORE_OPENBAO_KV_URL, then start the unit again."
fi
if [ "$status" != 200 ]; then
  fail key-store "The key store refused the read with HTTP $status. Nothing was written, and OpenBao stays sealed. Check the read token in $TOKEN_FILE and that it reads the namespace of this environment, then start the unit again."
fi

bad_key="The key store value does not decode to 32 bytes. Nothing was written, and OpenBao stays sealed. Replace the value by hand. Do not generate a new key over an OpenBao that already holds one."
clean=$(tr -d ' \n\r' < "$PART_FILE")
if ! printf '%s' "$clean" | base64 -d >/dev/null 2>&1; then
  fail key-store "$bad_key"
fi
bytes=$(printf '%s' "$clean" | base64 -d 2>/dev/null | wc -c | tr -d ' ')
if [ "$bytes" != 32 ]; then
  fail key-store "$bad_key"
fi
printf '%s' "$clean" > "$KEY_FILE"
chmod 400 "$KEY_FILE"
rm -f "$PART_FILE"

waited=0
until openbao_unsealed; do
  if [ "$waited" -ge "$UNSEAL_TIMEOUT" ]; then
    if [ "$seal_status_answered" = no ]; then
      fail unseal "KORE_OPENBAO_ADDR is unreachable: OpenBao at $OPENBAO_ADDR never answered within $UNSEAL_TIMEOUT seconds, so it stayed sealed. The key file is removed now. Set KORE_OPENBAO_ADDR for the unit to the OpenBao address that this host reaches, then start the unit again."
    fi
    fail unseal "OpenBao did not unseal within $UNSEAL_TIMEOUT seconds. The key file is removed now. Read the OpenBao log, then start the unit again."
  fi
  sleep 1
  waited=$((waited + 1))
done

printf '{"status":"unsealed","keyPath":"%s"}\n' "$KEY_FILE"
