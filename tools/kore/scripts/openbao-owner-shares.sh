#!/usr/bin/env bash
set -eu

usage() {
  echo "usage: openbao-owner-shares.sh <kore-local|kore-nonprod> [public-key-file]" >&2
  exit 2
}

[ "$#" -ge 1 ] && [ "$#" -le 2 ] || usage
name="$1"
key="${2:-}"

case "$name" in
  kore-local) kube=k3d-kore-local; window=count ;;
  kore-nonprod) kube=kore-nonprod; window=shares ;;
  *)
    echo "No context named $name. Use kore-local or kore-nonprod." >&2
    exit 2
    ;;
esac

for tool in kubectl jq base64; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "$tool is not on the PATH. Install it, then run this script again." >&2
    exit 2
  fi
done

pgp=""
if [ -n "$key" ]; then
  if [ ! -r "$key" ]; then
    echo "The public key file $key cannot be read. Pass the file of your public key, as the gpg export of it." >&2
    exit 2
  fi
  pgp=$(base64 < "$key" | tr -d '\n')
fi

logged_in=0
removed=0
client=""

kc() {
  kubectl --context "$kube" -n openbao "$@"
}

bao_env='BAO_ADDR=http://127.0.0.1:8200'

remove_login() {
  printf '%s\n' "$client" | kc exec -i openbao-0 -- sh -c \
    "read -r BAO_TOKEN && export BAO_TOKEN && $bao_env bao auth disable bootstrap" \
    || return 1
  removed=1
  kc delete serviceaccount openbao-bootstrap --ignore-not-found --wait=true
}

cleanup() {
  status=$?
  if [ "$logged_in" = 1 ] && [ "$removed" = 0 ]; then
    remove_login || echo "The login could not be removed. On $name, run bao auth disable bootstrap in the OpenBao pod, then delete the ServiceAccount openbao-bootstrap." >&2
  fi
  exit "$status"
}
trap cleanup EXIT

token=$(kc create token openbao-bootstrap --audience openbao-bootstrap --duration 600s) || {
  echo "kubectl could not create a token for openbao-bootstrap in namespace openbao on $name. Check that the ServiceAccount exists." >&2
  exit 1
}

login=$(printf '%s\n' "$token" | kc exec -i openbao-0 -- sh -c "$bao_env bao write -format=json auth/bootstrap/login role=bootstrap jwt=-") || {
  echo "The login at auth/bootstrap/login was refused on $name. Check that the auth mount bootstrap and its role exist." >&2
  exit 1
}
unset token
client=$(printf '%s' "$login" | jq -r '.auth.client_token')
unset login
logged_in=1

if [ -n "$pgp" ]; then
  payload=$(printf '%s\n%s\n' "$client" "$pgp")
  script='read -r BAO_TOKEN && read -r PGP && export BAO_TOKEN && BAO_ADDR=http://127.0.0.1:8200 bao write -format=json sys/rotate/recovery/init secret_shares=5 secret_threshold=3 "pgp_keys=$PGP"'
else
  payload="$client"
  script="read -r BAO_TOKEN && export BAO_TOKEN && $bao_env bao write -format=json sys/rotate/recovery/init secret_shares=5 secret_threshold=3"
fi
answer=$(printf '%s\n' "$payload" | kc exec -i openbao-0 -- sh -c "$script") || {
  echo "The recovery call was refused on $name. Check that the login policy grants sys/rotate/recovery/init." >&2
  exit 1
}
unset payload

count=$(printf '%s' "$answer" | jq '(.keys_base64 // .keys // []) | length')
if [ "$count" -eq 0 ]; then
  echo "No shares came back: shares exist already on $name. This run made none; tell owner-main." >&2
  exit 1
fi

if [ "$window" = count ]; then
  echo "$count recovery shares made; none printed on $name"
else
  printf '%s' "$answer" | jq -r '(.keys_base64 // .keys)[]'
  echo "$count recovery shares are printed above, to this window only. Store them now; this script keeps none."
fi
unset answer

remove_login
echo "The login bootstrap is removed and the ServiceAccount openbao-bootstrap is deleted on $name."

if printf '%s\n' "$client" | kc exec -i openbao-0 -- sh -c "read -r BAO_TOKEN && export BAO_TOKEN && $bao_env bao token lookup -format=json" >/dev/null 2>&1; then
  echo "The old token still works after the login was removed. Tell owner-main." >&2
  exit 1
fi
echo "The old token is refused on $name: bao token lookup gets no answer."
