set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
here="$root/demo/substrate"
trial="$root/substrate-trial"
registry="localhost:5001"
pins="$root/infra/hosts/vps/roles/agents/defaults/main.yaml"

pin() { sed -n "s/^$1: \"\(.*\)\"$/\1/p" "$pins"; }

version="$(pin agents_herdr_core_version)"
sha="$(pin agents_herdr_core_sha256)"
[ -n "$version" ] && [ -n "$sha" ] || { echo "STOPPED: no hc pin in $pins" >&2; exit 1; }

. "$trial/env.sh"
context="$(mktemp -d)"
trap 'rm -rf "$context"' EXIT
(cd "$trial/src" && clean env CGO_ENABLED=0 go build -o "$context/sandbox-server" ./demos/sandbox)
cp "$here/Dockerfile" "$context/Dockerfile"
clean docker build -q --build-arg HC_VERSION="$version" --build-arg HC_SHA256="$sha" \
  -t "$registry/kore-agent:trial" "$context"
clean docker push -q "$registry/kore-agent:trial"
image="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$registry/kore-agent:trial" | grep "^$registry/kore-agent@")"
echo "image $image with hc $version"
clean kubectl-ate delete actor-template agent-template -a ate-demo-sandbox >/dev/null 2>&1 || true
sed "s|IMAGE|$image|" "$here/actor-template.yaml" | clean kubectl-ate create actor-template -f -
