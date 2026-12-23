#!/usr/bin/env bash
set -euo pipefail

TRIAL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$TRIAL/../../.." && pwd)"
MANIFESTS="$TRIAL/manifests"
NS=kore-credential-provider
CONTEXT=kind-substrate-trial
REGISTRY=localhost:5001
JAVA=temurin-25.0.2+10.0.LTS
GRADLE=gradle@9.9.1
OPENBAO_REPO=openbao/openbao
OPENBAO_TAG=2.5.1
OPENBAO_DIGEST=sha256:87d715029a47328172774638cabfeb04d5b356678d660621b796b6a671f93581
PROVIDER_SERVICE=credential-provider.kore-credential-provider.svc
PROVIDER_ADDRESS="$PROVIDER_SERVICE:8443"
KUBECTL="${KORE_TRIAL_KUBECTL:-kubectl}"
WORK=""
PORT_FORWARD_PID=""

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

cleanup() {
  if [[ -n "$PORT_FORWARD_PID" ]]; then
    kill "$PORT_FORWARD_PID" 2>/dev/null || true
  fi
  if [[ -n "$WORK" ]]; then
    rm -rf "$WORK"
  fi
}

new_work() {
  WORK="$(mktemp -d "${KORE_TRIAL_TMP:-${TMPDIR:-/tmp}}/kore-trial.XXXXXX")"
  chmod 700 "$WORK"
  trap cleanup EXIT
}

require_kubeconfig() {
  [[ -n "${KORE_TRIAL_KUBECONFIG:-}" ]] || die "KORE_TRIAL_KUBECONFIG is not set. Set it to the path of the trial kubeconfig and run the command again."
  [[ -r "$KORE_TRIAL_KUBECONFIG" ]] || die "KORE_TRIAL_KUBECONFIG names no readable file. Set it to the path of the trial kubeconfig."
}

kc() {
  "$KUBECTL" --kubeconfig "$KORE_TRIAL_KUBECONFIG" --context "$CONTEXT" "$@"
}

require_registry() {
  curl -sf -m 10 "http://$REGISTRY/v2/" >/dev/null || die "The scratch registry $REGISTRY does not answer. Start the trial registry, then run the command again."
}

require_cluster() {
  kc version --request-timeout=20s >/dev/null 2>&1 || die "The cluster context $CONTEXT does not answer. Check KORE_TRIAL_KUBECONFIG and that the trial cluster is up."
}

mise_exec() {
  (cd "$ROOT" && mise exec "java@$JAVA" "$GRADLE" -- "$@")
}

copy_lib() {
  local app="$1" out="$2"
  mkdir -p "$out"
  TRIAL_LIB_DIR="$out" mise_exec gradle --no-daemon -q -p "$ROOT/$app" -I "$TRIAL/copy-lib.init.gradle.kts" copyTrialLib >"$WORK/$(basename "$app")-gradle.log" 2>&1 || {
    tail -n 40 "$WORK/$(basename "$app")-gradle.log" >&2
    die "The build of $app failed. The last lines of its log are above. Fix the build, then run install again."
  }
}

push_image() {
  local name="$1" stage="$2" log="$WORK/$1-docker.log" pushed digest
  cp "$TRIAL/Dockerfile" "$stage/Dockerfile"
  docker build -q -t "$REGISTRY/$name:build" "$stage" >"$log" 2>&1 || {
    tail -n 40 "$log" >&2
    die "The image $name did not build. The last lines of its log are above."
  }
  pushed="$(docker push "$REGISTRY/$name:build" 2>&1)" || die "The image $name did not push to $REGISTRY. Check the registry, then run install again."
  digest="$(printf '%s\n' "$pushed" | grep -o 'sha256:[0-9a-f]\{64\}' | tail -n 1)"
  [[ -n "$digest" ]] || die "The push of $name printed no digest. Run install again."
  printf '%s@%s\n' "$REGISTRY/$name" "$digest"
}

push_openbao() {
  local source="$OPENBAO_REPO@$OPENBAO_DIGEST" target="$REGISTRY/$OPENBAO_REPO:$OPENBAO_TAG" pushed digest
  docker pull -q "$source" >/dev/null 2>&1 || die "The OpenBao image $source did not pull. Check the network, then run install again."
  docker tag "$source" "$target"
  pushed="$(docker push "$target" 2>&1)" || die "The OpenBao image did not push to $REGISTRY. Check the registry, then run install again."
  digest="$(printf '%s\n' "$pushed" | grep -o 'sha256:[0-9a-f]\{64\}' | tail -n 1)"
  [[ -n "$digest" ]] || die "The push of the OpenBao image printed no digest. Run install again."
  printf '%s@%s\n' "$REGISTRY/$OPENBAO_REPO" "$digest"
}

render() {
  local source="$1" target="$2"
  sed \
    -e "s|__OPENBAO_IMAGE__|$OPENBAO_IMAGE|g" \
    -e "s|__PROVIDER_IMAGE__|$PROVIDER_IMAGE|g" \
    -e "s|__LAUNCHER_IMAGE__|$LAUNCHER_IMAGE|g" \
    -e "s|__RECORDER_IMAGE__|$RECORDER_IMAGE|g" \
    "$source" >"$target"
}

build_images() {
  echo "build: runtime libraries of the credential provider"
  copy_lib apps/credential-provider "$WORK/provider"
  echo "build: runtime libraries and classes of the Grants launcher"
  copy_lib apps/grants "$WORK/grants"
  echo "build: classes of the recording test server"
  mkdir -p "$WORK/recorder/classes" "$WORK/recorder/lib"
  (cd "$ROOT" && mise exec "java@$JAVA" -- javac -d "$WORK/recorder/classes" "$TRIAL/RecordingServer.java")
  echo "push: images to $REGISTRY"
  OPENBAO_IMAGE="$(push_openbao)"
  PROVIDER_IMAGE="$(push_image kore-credential-provider "$WORK/provider")"
  LAUNCHER_IMAGE="$(push_image kore-credential-grants "$WORK/grants")"
  RECORDER_IMAGE="$(push_image kore-recording-api "$WORK/recorder")"
}

apply_rendered() {
  local source="$1" name
  name="$(basename "$source")"
  render "$source" "$WORK/$name"
  kc apply -f "$WORK/$name" >/dev/null
  echo "applied: $name"
}

write_openbao_root() {
  local token
  token="$(openssl rand -hex 24)"
  printf 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: openbao-root\n  namespace: %s\nstringData:\n  token: %s\n' "$NS" "$token" >"$WORK/openbao-root.yaml"
  kc apply -f "$WORK/openbao-root.yaml" >/dev/null
  rm -f "$WORK/openbao-root.yaml"
  echo "applied: openbao-root secret (value not printed)"
}

bao_exec() {
  kc -n "$NS" exec -i deploy/openbao -- sh -c "export BAO_ADDR=http://127.0.0.1:8200 BAO_TOKEN=\"\$BAO_DEV_ROOT_TOKEN_ID\"; $1"
}

configure_openbao() {
  echo "configure: OpenBao kubernetes auth, read policy, role and the worker secret"
  bao_exec 'bao auth enable kubernetes' >/dev/null
  bao_exec 'bao write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc' >/dev/null
  bao_exec 'bao policy write kore-workers-read /dev/stdin' <"$TRIAL/openbao-policy.hcl" >/dev/null
  bao_exec 'bao write auth/kubernetes/role/kore-credential-provider bound_service_account_names=credential-provider bound_service_account_namespaces=kore-credential-provider token_policies=kore-workers-read token_ttl=10m token_max_ttl=30m' >/dev/null
  local value
  value="$(openssl rand -hex 24)"
  printf '%s' "$value" | bao_exec 'bao kv put secret/kore-workers/acme/payments value=@/dev/stdin' >/dev/null
  unset value
  echo "configured: the worker secret of suborg acme and grant payments (value not printed)"
}

verify_server_name() {
  kc -n "$NS" port-forward deploy/credential-provider 18443:8443 >"$WORK/port-forward.log" 2>&1 &
  PORT_FORWARD_PID=$!
  local tries=0 names=""
  until printf '%s\n' "$names" | grep -q "DNS:$PROVIDER_SERVICE"; do
    tries=$((tries + 1))
    [[ $tries -lt 30 ]] || die "The server certificate of the credential provider does not name $PROVIDER_SERVICE. Read the certificate's names with openssl, then fix the server name before the gateway step."
    sleep 1
    names="$(timeout 20 openssl s_client -connect 127.0.0.1:18443 -servername "$PROVIDER_SERVICE" -showcerts </dev/null 2>/dev/null \
      | awk '/BEGIN CERTIFICATE/{p=1} p{print} /END CERTIFICATE/{exit}' \
      | openssl x509 -noout -ext subjectAltName 2>/dev/null || true)"
  done
  kill "$PORT_FORWARD_PID" 2>/dev/null || true
  PORT_FORWARD_PID=""
  echo "verified: the server certificate names $PROVIDER_SERVICE"
}

install() {
  require_kubeconfig
  require_registry
  new_work
  require_cluster
  build_images
  echo "apply: namespace, OpenBao, the Grants launcher, the recording test server and the provider"
  kc apply -f "$MANIFESTS/namespace.yaml" >/dev/null
  write_openbao_root
  apply_rendered "$MANIFESTS/openbao.yaml"
  kc apply -f "$MANIFESTS/network-policies.yaml" >/dev/null
  kc -n "$NS" rollout restart deploy/openbao >/dev/null
  kc -n "$NS" rollout status deploy/openbao --timeout=240s
  configure_openbao
  apply_rendered "$MANIFESTS/grants-launcher.yaml"
  kc -n "$NS" rollout status deploy/credential-grants --timeout=240s
  kc -n "$NS" rollout status deploy/recording-api --timeout=240s
  apply_rendered "$MANIFESTS/credential-provider.yaml"
  kc -n "$NS" rollout status deploy/credential-provider --timeout=240s
  verify_server_name
  echo "install: ready for the gateway step"
  echo "gateway command: KORE_TRIAL_KUBECONFIG=<the trial kubeconfig> bash $TRIAL/trial.sh gateway"
}

gateway() {
  require_kubeconfig
  new_work
  require_cluster
  verify_server_name
  local index args
  index="$(kc -n ate-system get deploy atenet-egress -o json | jq -r '.spec.template.spec.containers | map(.name) | index("ext-proc")')"
  [[ "$index" != "null" ]] || die "The Deployment atenet-egress in ate-system has no container ext-proc. Read its containers with kubectl get deploy atenet-egress -n ate-system -o yaml, then stop."
  args="$(kc -n ate-system get deploy atenet-egress -o json | jq -r ".spec.template.spec.containers[$index].args // [] | join(\" \")")"
  if printf '%s' "$args" | grep -q -- '--credential-provider-name='; then
    echo "gateway: the credential provider arguments are already set; no change"
    return
  fi
  local patch
  patch="$(jq -n --argjson i "$index" --arg address "$PROVIDER_ADDRESS" --arg server "$PROVIDER_SERVICE" '[
    {op: "add", path: ("/spec/template/spec/containers/\($i)/args/-"), value: "--credential-provider-name=kore"},
    {op: "add", path: ("/spec/template/spec/containers/\($i)/args/-"), value: ("--credential-provider-address=" + $address)},
    {op: "add", path: ("/spec/template/spec/containers/\($i)/args/-"), value: ("--credential-provider-server-name=" + $server)},
    {op: "add", path: ("/spec/template/spec/containers/\($i)/args/-"), value: "--credential-provider-ca-file=/run/servicedns.podcert.ate.dev/trust-bundle.pem"},
    {op: "add", path: ("/spec/template/spec/containers/\($i)/args/-"), value: "--credential-provider-client-cert=/run/podidentity.podcert.ate.dev/credential-bundle.pem"}
  ]')"
  echo "gateway: adding the credential provider arguments at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  kc -n ate-system patch deploy atenet-egress --type=json -p "$patch" >/dev/null
  kc -n ate-system rollout status deploy/atenet-egress --timeout=300s
  echo "gateway: ready"
}

prove() {
  die "The prove command is not written yet. It follows the gateway step. Run install and gateway first."
}

case "${1:-}" in
  install) install ;;
  gateway) gateway ;;
  prove) prove ;;
  *) die "Usage: trial.sh install | gateway | prove. Run install first, then gateway when agent-runtime-lead agrees the time." ;;
esac
