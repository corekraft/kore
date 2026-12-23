set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
registry="${REGISTRY:-localhost:5001}"
space=ate-demo-sandbox
template=agent-template
only="--ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"

[ -n "${KUBECONFIG:-}" ] || {
  echo "STOPPED: no kubeconfig is named. Set KUBECONFIG to the kubeconfig of the trial cluster;" \
    "the default kubeconfig is never used." >&2
  exit 1
}
export KUBECONFIG

args="$(kubectl -n ate-system get deploy atenet-router -o jsonpath='{.spec.template.spec.containers[*].args}')"
[ "$(grep -o -- '--ingress-allowed-spiffe-ids' <<<"$args" | wc -l)" -eq 1 ] && grep -qF "\"$only\"" <<<"$args" || {
  echo "STOPPED: atenet-router admits more than agent-runtime, and the actor image opens a shell." \
    "Set $only on the deployment atenet-router, then run this again." >&2
  exit 1
}

docker build -q -t "$registry/kore-agent:trial" "$here/../../image"
docker push -q "$registry/kore-agent:trial"
image="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$registry/kore-agent:trial" |
  grep "^$registry/kore-agent@")"
echo "image $image"
if kubectl-ate get actor-template "$template" -a "$space" >/dev/null 2>&1; then
  kubectl-ate delete actor-template "$template" -a "$space"
fi
sed "s|IMAGE|$image|" "$here/actor-template.yaml" | kubectl-ate create actor-template -f -
