set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
here="$root/demo/substrate"
trial="$root/substrate-trial"
registry="localhost:5001"
space=ate-demo-sandbox
only="--ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"
export PATH="$HOME/.local/bin:$PATH"

context="$(mktemp -d)"
trap 'rm -rf "$context"' EXIT
mise exec "java@temurin-25.0.2+10.0.LTS" gradle@9.9.1 -- gradle --no-daemon -q -p "$root/apps/agent-runtime" bootJar
cp "$(find "$root/apps/agent-runtime/build/libs" -name '*.jar' ! -name '*-plain.jar' | head -1)" "$context/agent-runtime.jar"
cp "$trial/bin/kubectl-ate" "$context/kubectl-ate"
cp "$here/Dockerfile.service" "$context/Dockerfile"

. "$trial/env.sh"

echo "== the router admits only agent-runtime"
clean kubectl -n ate-system get deploy atenet-router -o json |
  python3 -I -c 'import json, sys
containers = json.load(sys.stdin)["spec"]["template"]["spec"]["containers"]
args = next(c for c in containers if c["name"] == "atenet-router")["args"]
args = [sys.argv[1] if a.startswith("--ingress-allowed-spiffe-ids=") else a for a in args]
print(json.dumps({"spec": {"template": {"spec": {"containers": [{"name": "atenet-router", "args": args}]}}}}))' \
    "$only" >"$context/router-patch.json"
clean kubectl -n ate-system patch deployment atenet-router --patch-file "$context/router-patch.json"
clean kubectl -n ate-system rollout status deployment atenet-router --timeout=180s | tail -1

echo "== the actor template"
bash "$here/build.sh"

echo "== the service"
clean docker build -q -t "$registry/kore-agent-runtime:trial" "$context"
clean docker push -q "$registry/kore-agent-runtime:trial"
image="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$registry/kore-agent-runtime:trial" | grep "^$registry/kore-agent-runtime@")"
sed "s|IMAGE|$image|" "$here/service.yaml" | clean kubectl apply -f -

if ! clean kubectl-ate get access-policy -a $space -o yaml 2>/dev/null |
  grep -qF "system:serviceaccount:agent-runtime:agent-runtime"; then
  printf 'bindings:\n- role: editor\n  members:\n  - user:system:serviceaccount:agent-runtime:agent-runtime\n' |
    clean kubectl-ate create access-policy -a $space -f -
fi
clean kubectl -n agent-runtime rollout status deployment agent-runtime --timeout=180s | tail -1
