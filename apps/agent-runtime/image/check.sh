#!/usr/bin/env bash
set -euo pipefail
image=${1:?"Usage: bash apps/agent-runtime/image/check.sh <image> <commit of corekraft/kore that built it>"}
commit=${2:?"Usage: bash apps/agent-runtime/image/check.sh <image> <commit of corekraft/kore that built it>"}
here=$(dirname "$(readlink -f "$0")")
root=$(git -C "$here" rev-parse --show-toplevel)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/source" "$work/scan"
git -C "$root" archive --format=tar "$commit" | tar -x -C "$work/source"
chmod -R a+rX "$work"

docker run --rm --network none -v "$work/source:/source:ro" -v "$here/check_tools.py:/check_tools.py:ro" "$image" sh -ec '
  cp -r /source /tmp/kore
  cd /tmp/kore
  python3 /check_tools.py /home/agent/tools/mise.toml
  npm ci --offline --ignore-scripts --no-audit --no-fund --prefix tools/harness
  mise run harness-build
  test -s skills/bin/harness.mjs
  echo "The harness built with no network."
'

docker save "$image" --output "$work/scan/image.tar"
docker run --rm -v "$work/scan:/scan" \
  ghcr.io/aquasecurity/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 \
  image --input /scan/image.tar --scanners secret --exit-code 1 --quiet
echo "The secret scan of each layer found nothing."
