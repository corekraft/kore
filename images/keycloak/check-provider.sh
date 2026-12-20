#!/usr/bin/env bash
set -euo pipefail

image="$1"
provider="kore-session-claim"
name="kore-keycloak-check-$$"
password="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"

cleanup() {
  docker rm -f "$name" > /dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --name "$name" -p 127.0.0.1::8080 \
  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin \
  -e "KC_BOOTSTRAP_ADMIN_PASSWORD=$password" \
  "$image" start-dev > /dev/null

port="$(docker port "$name" 8080 | sed -E 's/.*:([0-9]+)$/\1/' | head -n 1)"
url="http://127.0.0.1:$port"

ready=0
for _ in $(seq 1 120); do
  if curl -fsS "$url/realms/master" > /dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 2
done
if [[ "$ready" -ne 1 ]]; then
  echo "Keycloak at $url did not answer within 240 seconds for $image. Open the container log: docker logs $name" >&2
  exit 1
fi

token="$(curl -fsS -X POST "$url/realms/master/protocol/openid-connect/token" \
  -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$password" | jq -r '.access_token')"
if [[ -z "$token" || "$token" == "null" ]]; then
  echo "The admin token request to $image returned no access token. Open the container log: docker logs $name" >&2
  exit 1
fi

mappers="$(curl -fsS -H "authorization: Bearer $token" "$url/admin/serverinfo" \
  | jq -r '.providers["protocol-mapper"].providers | keys[]')"
if ! grep -qx "$provider" <<< "$mappers"; then
  echo "No protocol mapper named $provider is listed by $image, so the session mapper jar does not load. Stop the release: the image is not pushed or signed. Check the jar and the Keycloak version in images/keycloak/session-mapper/build.gradle.kts." >&2
  exit 1
fi
echo "$provider is listed among the protocol mappers of $image."
