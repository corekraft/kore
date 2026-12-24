set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
registry="${REGISTRY:-localhost:5001}"
space=ate-demo-sandbox
only="--ingress-allowed-spiffe-ids=spiffe://cluster.local/ns/agent-runtime/sa/agent-runtime"

stop() {
  echo "STOPPED: $*" >&2
  exit 1
}

[ -n "${KUBECONFIG:-}" ] ||
  stop "no kubeconfig is named. Set KUBECONFIG to the kubeconfig of the trial cluster;" \
    "the default kubeconfig is never used."
export KUBECONFIG

kubectl -n ate-system rollout status deploy atenet-router --timeout=60s >&2 ||
  stop "atenet-router is not ready or its rollout is not done, so an old pod can admit more callers." \
    "Run kubectl -n ate-system describe deploy atenet-router, then run this again when it is ready."
args="$(kubectl -n ate-system get deploy atenet-router -o jsonpath='{.spec.template.spec.containers[*].args}')"
[ "$(grep -o -- '--ingress-allowed-spiffe-ids' <<<"$args" | wc -l)" -eq 1 ] && grep -qF "\"$only\"" <<<"$args" ||
  stop "atenet-router admits more than agent-runtime, and the actor image opens a shell." \
    "Set $only on the deployment atenet-router, then run this again."

docker build -q -t "$registry/kore-agent:trial" "$here/../../image" >&2
docker push -q "$registry/kore-agent:trial" >&2
image="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$registry/kore-agent:trial" |
  grep "^$registry/kore-agent@")" ||
  stop "docker holds no digest for $registry/kore-agent." \
    "Set REGISTRY to the registry name as docker image inspect shows it."

manifest="$(sed "s|IMAGE|$image|" "$here/actor-template.yaml")"
template="agent-template-$(sha256sum <<<"$manifest" | cut -c1-12)"
if found="$(kubectl-ate get actor-template "$template" -a "$space" 2>&1)"; then
  echo "The actor template $template holds this image and these settings, so nothing changes." \
    "To make it again, run kubectl-ate delete actor-template $template -a $space first." >&2
else
  grep -qF "code = NotFound" <<<"$found" ||
    stop "kubectl-ate cannot read the actor template $template: $found." \
      "Check that KUBECONFIG names the trial cluster and that kubectl-ate get actor-template -a $space answers," \
      "then run this again."
  sed "s|NAME|$template|" <<<"$manifest" | kubectl-ate create actor-template -f - >&2 ||
    stop "kubectl-ate did not create the actor template $template; its cause is above." \
      "Fix that cause, then run this again."
fi
echo "$template"
