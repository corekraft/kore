set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app="$(cd "$here/../.." && pwd)"
export REGISTRY="${REGISTRY:-localhost:5001}"
space=ate-demo-sandbox
member="user:system:serviceaccount:agent-runtime:agent-runtime"
only="--ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"

stop() {
  echo "STOPPED: $*" >&2
  exit 1
}

[ -n "${KUBECONFIG:-}" ] ||
  stop "no kubeconfig is named. Set KUBECONFIG to the kubeconfig of the trial cluster;" \
    "the default kubeconfig is never used."
export KUBECONFIG
ate="$(command -v kubectl-ate)" ||
  stop "kubectl-ate is not on PATH. Add the folder of the kubectl-ate binary of the trial to PATH."

context="$(mktemp -d)"
trap 'rm -rf "$context"' EXIT
mise exec java@temurin-25.0.2+10.0.LTS gradle@9.9.1 -- gradle --no-daemon -q -p "$app" demoJar >&2
cp "$app/build/libs/agent-runtime-demo.jar" "$context/agent-runtime.jar"
cp "$ate" "$context/kubectl-ate"
cp "$here/Dockerfile.service" "$context/Dockerfile"

kubectl-ate get atespace "$space" >/dev/null ||
  stop "the atespace $space cannot be read; its cause is above. If it is not there," \
    "run kubectl-ate create atespace $space, then run this again."
if ! policy="$(kubectl-ate get access-policy -a "$space" -o yaml 2>&1)"; then
  grep -qF "code = NotFound" <<<"$policy" ||
    stop "kubectl-ate cannot read the access policy of $space: $policy." \
      "Check that the Substrate API answers, then run this again."
  printf 'bindings:\n- role: editor\n  members:\n  - %s\n' "$member" |
    kubectl-ate create access-policy -a "$space" -f - >&2
elif ! grep -qE "$member\$" <<<"$policy"; then
  stop "the access policy of $space has no binding for $member, and this script does not change a policy" \
    "that exists. Add the member to the output of kubectl-ate get access-policy -a $space -o yaml, send it" \
    "with kubectl-ate update access-policy -a $space -f <file>, then run this again."
fi

echo "== the router admits only agent-runtime" >&2
kubectl -n ate-system get deploy atenet-router -o json |
  python3 -I -c 'import json, sys
containers = json.load(sys.stdin)["spec"]["template"]["spec"]["containers"]
args = next(c for c in containers if c["name"] == "atenet-router")["args"]
kept = [a for a in args if not a.startswith("--ingress-allowed-spiffe-ids")]
kept.insert(next((i for i, a in enumerate(args) if a not in kept), len(kept)), sys.argv[1])
print(json.dumps({"spec": {"template": {"spec": {"containers": [{"name": "atenet-router", "args": kept}]}}}}))' \
    "$only" >"$context/router-patch.json"
kubectl -n ate-system patch deployment atenet-router --patch-file "$context/router-patch.json" >&2
kubectl -n ate-system rollout status deployment atenet-router --timeout=180s >&2

echo "== the actor template" >&2
template="$(bash "$here/build.sh")"

echo "== the service" >&2
docker build -q -t "$REGISTRY/kore-agent-runtime:trial" "$context" >&2
docker push -q "$REGISTRY/kore-agent-runtime:trial" >&2
image="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$REGISTRY/kore-agent-runtime:trial" |
  grep "^$REGISTRY/kore-agent-runtime@")" ||
  stop "docker holds no digest for $REGISTRY/kore-agent-runtime." \
    "Set REGISTRY to the registry name as docker image inspect shows it."
sed -e "s|IMAGE|$image|" -e "s|TEMPLATE|$template|" "$here/service.yaml" | kubectl apply -f -
kubectl -n agent-runtime rollout status deployment agent-runtime --timeout=180s
