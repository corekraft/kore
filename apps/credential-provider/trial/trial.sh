#!/usr/bin/env bash
set -euo pipefail

TRIAL="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$TRIAL/../../.." && pwd)"
MANIFESTS="$TRIAL/manifests"
NS=kore-credential-provider
ATESPACE=ate-demo-sandbox
ACTOR_TEMPLATE=kore-credential-trial
CONTEXT=kind-substrate-trial
REGISTRY=localhost:5001
JAVA=temurin-25.0.2+10.0.LTS
GRADLE=gradle@9.9.1
OPENBAO_REPO=openbao/openbao
OPENBAO_TAG=2.5.1
OPENBAO_DIGEST=sha256:87d715029a47328172774638cabfeb04d5b356678d660621b796b6a671f93581
PYTHON=python@3.13.5
KUBECTL_ATE_SHA256=249ad8d16424c61bc03a941f47212de70288a212407b95084d058532bced320e
PROVIDER_SERVICE=credential-provider.kore-credential-provider.svc
PROVIDER_ADDRESS="$PROVIDER_SERVICE:8443"
RECORDING_HOST=recording-api.kore-credential-provider.svc
RECORDING_URL=""
SUBORG=acme
GRANT=payments
KUBECTL=kubectl
WORK=""
PORT_FORWARD_PID=""
SNAPSHOT_PORT=39900
SNAPSHOT_PID=""
SNAPSHOT_BUCKET=""
RUSTFS_ACCESS=""
RUSTFS_SECRET=""
FORWARD_PIDS=()
ACTORS=()
FAILED=0
PROOF_COUNT=9
ROLE_TOKEN=""
VALUE=""
VALUE_C=""
OPENBAO_IMAGE=""
PROVIDER_IMAGE=""
LAUNCHER_IMAGE=""
RECORDER_IMAGE=""
ACTOR_IMAGE=""
KUBECTL_ATE=kubectl-ate

die() {
  printf '%s\n' "$1" >&2
  exit 1
}

cleanup() {
  delete_trial_actors || true
  local pid
  for pid in ${FORWARD_PIDS[@]+"${FORWARD_PIDS[@]}"} "$PORT_FORWARD_PID"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  if [[ -n "$WORK" ]]; then
    rm -rf "$WORK"
  fi
}

new_work() {
  WORK="$(mktemp -d)"
  chmod 700 "$WORK"
  trap cleanup EXIT
}

require_kubeconfig() {
  [[ -n "${KORE_TRIAL_KUBECONFIG:-}" ]] || die "KORE_TRIAL_KUBECONFIG is not set. Set it to the path of the trial kubeconfig and run the command again."
  [[ -r "$KORE_TRIAL_KUBECONFIG" ]] || die "KORE_TRIAL_KUBECONFIG names no readable file. Set it to the path of the trial kubeconfig."
}

require_ate() {
  local path digest
  path="$(command -v "$KUBECTL_ATE")" || die "kubectl-ate is not on PATH. Put the trial kubectl-ate binary on PATH, then run prove again."
  digest="$(sha256sum "$path" | cut -d' ' -f1)"
  [[ "$digest" == "$KUBECTL_ATE_SHA256" ]] || die "The kubectl-ate on PATH has sha256 $digest, not the trial build $KUBECTL_ATE_SHA256. Put the trial kubectl-ate binary from the Agent Substrate tree on PATH, then run prove again."
}

require_trial_context() {
  local current
  current="$("$KUBECTL" --kubeconfig "$KORE_TRIAL_KUBECONFIG" config current-context 2>/dev/null || true)"
  [[ "$current" == "$CONTEXT" ]] || die "The current context of KORE_TRIAL_KUBECONFIG is \"$current\", and this script changes only the context $CONTEXT. Set the current context of the kubeconfig to $CONTEXT, then run the command again."
}

kc() {
  require_trial_context
  "$KUBECTL" --kubeconfig "$KORE_TRIAL_KUBECONFIG" --context "$CONTEXT" "$@"
}

ate() {
  require_trial_context
  require_ate
  "$KUBECTL_ATE" --kubeconfig "$KORE_TRIAL_KUBECONFIG" --context "$CONTEXT" "$@" 2> >(grep -v "no --token-file given" >&2)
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
    die "The build of $app failed. The last lines of its log are above. Fix the build, then run the command again."
  }
}

push_image() {
  local name="$1" stage="$2" log="$WORK/$1-docker.log" pushed digest
  cp "$TRIAL/Dockerfile" "$stage/Dockerfile"
  docker build -q -t "$REGISTRY/$name:build" "$stage" >"$log" 2>&1 || {
    tail -n 40 "$log" >&2
    die "The image $name did not build. The last lines of its log are above. Fix the cause in the log, then run the command again."
  }
  pushed="$(docker push "$REGISTRY/$name:build" 2>&1)" || die "The image $name did not push to $REGISTRY. Check the registry, then run the command again."
  digest="$(printf '%s\n' "$pushed" | grep -o 'sha256:[0-9a-f]\{64\}' | tail -n 1)"
  [[ -n "$digest" ]] || die "The push of $name printed no digest. Run the command again."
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
    -e "s|__ACTOR_IMAGE__|$ACTOR_IMAGE|g" \
    "$source" >"$target"
}

build_images() {
  echo "build: runtime libraries of the credential provider"
  copy_lib apps/credential-provider "$WORK/provider"
  echo "build: runtime libraries and classes of the Grants launcher"
  copy_lib apps/grants "$WORK/grants"
  (cd "$ROOT" && mise exec "java@$JAVA" -- javac -d "$WORK/grants/classes" "$TRIAL/TcpRelay.java")
  echo "build: classes of the recording test server"
  mkdir -p "$WORK/recorder/classes" "$WORK/recorder/lib"
  (cd "$ROOT" && mise exec "java@$JAVA" -- javac -d "$WORK/recorder/classes" "$TRIAL/RecordingServer.java")
  echo "push: images to $REGISTRY"
  OPENBAO_IMAGE="$(push_openbao)"
  PROVIDER_IMAGE="$(push_image kore-credential-provider "$WORK/provider")"
  LAUNCHER_IMAGE="$(push_image kore-credential-grants "$WORK/grants")"
  RECORDER_IMAGE="$(push_image kore-recording-api "$WORK/recorder")"
}

build_actor() {
  echo "build: the test actor image"
  mkdir -p "$WORK/actor/classes" "$WORK/actor/lib"
  (cd "$ROOT" && mise exec "java@$JAVA" -- javac -d "$WORK/actor/classes" "$TRIAL/RecordingServer.java" "$TRIAL/TrialClient.java")
  ACTOR_IMAGE="$(push_image kore-trial-actor "$WORK/actor")"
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
  printf 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: openbao-root\n  namespace: %s\nstringData:\n  token: %s\n' "$NS" "$token" | kc apply -f - >/dev/null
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
  bao_exec 'bao write auth/kubernetes/role/kore-credential-provider bound_service_account_names=credential-provider bound_service_account_namespaces=kore-credential-provider token_policies=kore-workers-read token_ttl=60s token_max_ttl=60s token_num_uses=1 token_no_default_policy=true audience=openbao' >/dev/null
  local value
  value="$(openssl rand -hex 24)"
  printf '%s' "$value" | bao_exec 'bao kv put secret/kore-workers/acme/payments value=@/dev/stdin' >/dev/null
  value="$(openssl rand -hex 24)"
  printf '%s' "$value" | bao_exec 'bao kv put secret/kore-workers/acme/refunds value=@/dev/stdin' >/dev/null
  value="$(openssl rand -hex 24)"
  printf '%s' "$value" | bao_exec 'bao kv put secret/kore-workers/globex/payments value=@/dev/stdin' >/dev/null
  unset value
  echo "configured: the worker secrets of suborg acme, grants payments and refunds, and of suborg globex, grant payments (values not printed)"
  bao_exec 'bao token revoke -self' >/dev/null
  if kc -n "$NS" exec deploy/openbao -- sh -c 'export BAO_ADDR=http://127.0.0.1:8200 BAO_TOKEN="$BAO_DEV_ROOT_TOKEN_ID"; bao token lookup' >/dev/null 2>&1; then
    die "The OpenBao root token still works after the revoke. Stop, and check the OpenBao pod before anything else."
  fi
  echo "revoked: the OpenBao root token is rejected (value not printed)"
}

verify_server_name() {
  require_trial_context
  local tries=0 pod
  until [[ "$(kc -n "$NS" get pods -l app=credential-provider --no-headers 2>/dev/null | grep -c .)" -eq 1 ]]; do
    tries=$((tries + 1))
    [[ $tries -lt 120 ]] || die "More than one credential-provider pod is still running. Wait for the old pod to end, then run the command again."
    sleep 2
  done
  pod="$(kc -n "$NS" get pods -l app=credential-provider -o jsonpath='{.items[0].metadata.name}')"
  kc -n "$NS" wait --for=condition=Ready "pod/$pod" --timeout=120s >/dev/null || die "The credential provider pod $pod is not Ready. Read its log with kubectl logs, then run install again."
  kc -n "$NS" port-forward "pod/$pod" 18443:8443 >"$WORK/port-forward.log" 2>&1 &
  PORT_FORWARD_PID=$!
  tries=0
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

wait_single_pod() {
  local app="$1" tries=0
  until [[ "$(kc -n "$NS" get pods -l "app=$app" --no-headers 2>/dev/null | grep -c .)" -eq 1 ]]; do
    tries=$((tries + 1))
    [[ $tries -lt 120 ]] || die "More than one $app pod is still running. Wait for the old pod to end, then run the command again."
    sleep 2
  done
}

wait_openbao_listening() {
  local tries=0
  until bao_exec 'bao status' >/dev/null 2>&1; do
    tries=$((tries + 1))
    [[ $tries -lt 120 ]] || die "OpenBao does not answer in its pod. Read its log with kubectl logs deploy/openbao, then run install again."
    sleep 2
  done
}

install() {
  require_kubeconfig
  require_trial_context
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
  wait_single_pod openbao
  wait_openbao_listening
  configure_openbao
  apply_rendered "$MANIFESTS/grants-launcher.yaml"
  kc -n "$NS" rollout status deploy/credential-grants --timeout=240s
  kc -n "$NS" rollout status deploy/recording-api --timeout=240s
  apply_rendered "$MANIFESTS/credential-provider.yaml"
  kc -n "$NS" rollout status deploy/credential-provider --timeout=240s
  verify_server_name
  echo "install: ready"
}

gateway() {
  require_kubeconfig
  require_trial_context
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

forward() {
  require_trial_context
  kc -n "$NS" port-forward "$1" "$2:$3" >"$WORK/forward-$2.log" 2>&1 &
  FORWARD_PIDS+=("$!")
}

role_login() {
  local jwt login
  jwt="$(kc -n "$NS" create token credential-provider --duration=30m --audience=openbao)" || return 1
  login="$(printf '%s' "$jwt" | kc -n "$NS" exec -i deploy/openbao -- sh -c 'export BAO_ADDR=http://127.0.0.1:8200; bao write -format=json auth/kubernetes/login role=kore-credential-provider jwt=@/dev/stdin')" || return 1
  ROLE_TOKEN="$(jq -r '.auth.client_token // empty' <<<"$login")"
  [[ -n "$ROLE_TOKEN" ]]
}

role_bao() {
  role_login || return 1
  printf '%s\n' "$ROLE_TOKEN" | kc -n "$NS" exec -i deploy/openbao -- sh -c "read -r BAO_TOKEN; export BAO_ADDR=http://127.0.0.1:8200 BAO_TOKEN; $1" 2>&1
}

actor_json() {
  ate get actor "$1" -a "$ATESPACE" -o json
}

actor_ip() {
  jq -r '.status.workerAssignment.workerPodIps[0] // empty' <<<"$(actor_json "$1")"
}

actor_exec() {
  local actor="$1" command="$2" json pod node uid sandboxes matching root runsc
  require_trial_context
  json="$(actor_json "$actor")"
  pod="$(jq -r '.status.workerAssignment.workerPod // empty' <<<"$json")"
  node="$(jq -r '.status.workerAssignment.nodeName // empty' <<<"$json")"
  uid="$(jq -r '.metadata.uid // empty' <<<"$json")"
  [[ -n "$pod" && -n "$node" ]] || { echo "the actor $actor has no worker"; return 1; }
  sandboxes="$(docker exec "$node" sh -c 'for p in /proc/[0-9]*; do c=$(tr "\0" " " <$p/cmdline 2>/dev/null); case "$c" in runsc-sandbox*) echo "$c";; esac; done')"
  matching="$(grep -F -- "$uid" <<<"$sandboxes" || true)"
  if [[ -z "$matching" ]]; then
    matching="$sandboxes"
  fi
  if [[ "$(grep -c . <<<"$matching")" -ne 1 ]]; then
    echo "the sandbox of the actor $actor on $node is not single or not found"
    return 1
  fi
  root="$(grep -o -- '--root=[^ ]*' <<<"$matching" | cut -d= -f2)"
  runsc="$(docker exec "$node" sh -c 'find /var/lib/ate -maxdepth 8 -type f -name runsc 2>/dev/null | head -n 1')"
  kc -n "$ATESPACE" exec "$pod" -c worker -- "$runsc" --root="$root" exec --user 1000:1000 --cwd /tmp trial sh -c "$command"
}

actor_request() {
  actor_exec "$1" "java -Djdk.httpclient.allowRestrictedHeaders=host -cp /app/classes TrialClient '$2' '$3' '${4:-}' '${5:-}' '${6:-}'" 2>&1 | grep -E '^(status|unreachable) ' | tail -n 1 || true
}

provider_decisions() {
  local logs
  logs="$(kc -n "$NS" logs deploy/credential-provider)" || return 1
  printf '%s\n' "$logs" | grep -c "sandboxId=$1 " || true
}

recorded_bearer_present() {
  local recorded
  recorded="$(curl -sS --retry 5 --retry-all-errors --retry-delay 1 http://127.0.0.1:38082/recorded)" || return 2
  printf '%s\n' "$recorded" | grep -xF -- "Bearer $1" >/dev/null
}

create_actor() {
  ate create actor "$1" -a "$ATESPACE" --template "$ACTOR_TEMPLATE" >/dev/null || die "The actor $1 was not created. Read the error above, then run prove again."
  ACTORS+=("$1")
  ate resume actor "$1" -a "$ATESPACE" >/dev/null || die "The actor $1 did not resume. Read the error above, then run prove again."
}

create_policy() {
  local file="$WORK/policy-$1.json"
  jq -n --arg uri "$2" '{rules: [{http: {hostnames: ["recording-api.kore-credential-provider.svc"], ports: {numbers: [80]}, effects: {replaceHeaders: [{header: "Authorization", prefix: "Bearer ", credentialUri: $uri}]}}}]}' >"$file"
  ate create egress-policy "$1" -a "$ATESPACE" -f "$file" >/dev/null || die "The egress policy of $1 was not created. Read the error above, then run prove again."
}

issue_identity() {
  local sandbox="$1" grant="$2" body response id state expires
  require_trial_context
  expires="$(date -u -d '+1 hour' +%Y-%m-%dT%H:%M:%SZ)"
  body="$WORK/identity-$sandbox.json"
  jq -n --arg sandbox "$sandbox" --arg suborg "$SUBORG" --arg grant "$grant" --arg expires "$expires" '{sandboxId: $sandbox, suborg: $suborg, product: "kore", lane: "lane-trial", idea: "idea-trial", requestedBy: "agent-trial", egress: ["api-example"], secrets: [$grant], expiresAt: $expires}' >"$body"
  response="$(curl -sS --retry 10 --retry-all-errors --retry-delay 1 -H 'Content-Type: application/json' --data-binary @"$body" http://127.0.0.1:38081/api/v1/worker-identities)"
  id="$(jq -r '.workerIdentityId // empty' <<<"$response")"
  state="$(jq -r '.state // empty' <<<"$response")"
  [[ -n "$id" && "$state" == active ]] || die "The Grants launcher did not issue an active identity for a trial sandbox. Its answer: $(jq -c '.message // .' <<<"$response" 2>/dev/null || echo unreadable)"
  printf '%s\n' "$id"
}

revoke_identity() {
  require_trial_context
  curl -sS -o /dev/null -w '%{http_code}' --retry 10 --retry-all-errors --retry-delay 1 -X DELETE "http://127.0.0.1:38081/api/v1/worker-identities/$1"
}

search_nodes() {
  local pattern="$1" node rc found=1 nodes
  require_trial_context
  nodes="$(kc get nodes -o jsonpath='{.items[*].metadata.name}')" || return 2
  for node in $nodes; do
    rc=0
    printf '%s\n' "$pattern" | docker exec -i "$node" sh -c 'grep -rlaF -f - /var/lib/ate' >/dev/null || rc=$?
    case "$rc" in
      0) found=0 ;;
      1) ;;
      *) return 2 ;;
    esac
  done
  return "$found"
}

delete_trial_actors() {
  [[ ${#ACTORS[@]} -gt 0 ]] || return 0
  local actor
  for actor in "${ACTORS[@]}"; do
    ate delete egress-policy "$actor" -a "$ATESPACE" >/dev/null 2>&1 || true
    ate delete actor "$actor" -a "$ATESPACE" >/dev/null 2>&1 || true
  done
  ACTORS=()
}

proof_grant_gets_value() {
  local status rc=0
  status="$(actor_request "$ACTOR_A" "$RECORDING_URL" placeholder "$RECORDING_HOST")"
  [[ "$status" == "status 200" ]] || { echo "actor A's request answered: ${status:-no answer}. Check the provider log line for the sandbox id, and that the actor's SPIFFE id ends in sandbox-$UUID_A"; return 1; }
  recorded_bearer_present "$VALUE" || rc=$?
  case "$rc" in
    0) ;;
    1) echo "the test server did not record the made-up value in the Authorization header"; return 1 ;;
    *) echo "the test server's record could not be read"; return 1 ;;
  esac
  echo "actor A got status 200 and the test server recorded the made-up value"
}

proof_no_grant_refused() {
  local status
  status="$(actor_request "$ACTOR_B" "$RECORDING_URL" placeholder "$RECORDING_HOST")"
  [[ "$status" == "status 403" ]] || { echo "actor B, with no grant, answered: ${status:-no answer}, not 403"; return 1; }
  echo "actor B, with no grant, got 403"
}

proof_revoke_refuses() {
  local code start status elapsed
  code="$(revoke_identity "$ID_A")"
  [[ "$code" == 204 ]] || { echo "the revoke of actor A's identity answered $code, not 204"; return 1; }
  start="$(date +%s)"
  while true; do
    status="$(actor_request "$ACTOR_A" "$RECORDING_URL" placeholder "$RECORDING_HOST")"
    if [[ "$status" == "status 403" ]]; then
      break
    fi
    elapsed=$(( $(date +%s) - start ))
    if [[ $elapsed -gt 120 ]]; then
      echo "actor A still gets an answer of ${status:-none} 120 seconds after the revoke"
      return 1
    fi
    sleep 1
  done
  echo "actor A got 403 $(( $(date +%s) - start )) seconds after the revoke"
}

proof_other_suborg_refused() {
  local status
  status="$(actor_request "$ACTOR_D" "$RECORDING_URL" placeholder "$RECORDING_HOST")"
  [[ "$status" == "status 403" ]] || { echo "actor D, whose URI names another suborg, answered: ${status:-no answer}, not 403"; return 1; }
  echo "actor D, whose URI names suborg globex, got 403"
}

proof_actor_isolation() {
  local ip_b status
  ip_b="$(actor_ip "$ACTOR_B")"
  [[ -n "$ip_b" ]] || { echo "actor B has no worker IP, so the reach test cannot run"; return 1; }
  status="$(actor_request "$ACTOR_B" "http://127.0.0.1:8080/" "")"
  [[ "$status" == "status 200" ]] || { echo "control failed: actor B cannot reach its own listener on loopback ($status)"; return 1; }
  status="$(actor_request "$ACTOR_A" "http://$ip_b:8080/" "")"
  [[ "$status" != "status 200" && -n "$status" ]] || { echo "actor A reached actor B: $status"; return 1; }
  echo "actor A cannot reach actor B (answer: $status); actor B's own listener answers 200 on loopback"
}

actor_uid() {
  jq -r '.metadata.uid // empty' <<<"$(actor_json "$1")"
}

snapshot_store() {
  local location
  location="$(kc -n ate-system get cm ate-api-server-envvars -o jsonpath='{.data.ATE_API_SNAPSHOT_LOCATION}')"
  SNAPSHOT_BUCKET="${location#gs://}"
  SNAPSHOT_BUCKET="${SNAPSHOT_BUCKET%%/*}"
  [[ -n "$SNAPSHOT_BUCKET" ]] || return 1
  RUSTFS_ACCESS="$(kc -n ate-system get deploy rustfs -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="RUSTFS_ACCESS_KEY")].value}')"
  RUSTFS_SECRET="$(kc -n ate-system get deploy rustfs -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="RUSTFS_SECRET_KEY")].value}')"
  [[ -n "$RUSTFS_ACCESS" && -n "$RUSTFS_SECRET" ]] || return 1
}

forward_snapshot_store() {
  require_trial_context
  kc -n ate-system port-forward svc/rustfs "$SNAPSHOT_PORT:9000" >"$WORK/forward-rustfs.log" 2>&1 &
  SNAPSHOT_PID=$!
  local tries=0
  until curl -s -o /dev/null -m 3 "http://127.0.0.1:$SNAPSHOT_PORT/"; do
    tries=$((tries + 1))
    [[ $tries -lt 30 ]] || return 1
    sleep 1
  done
}

scan_snapshots_of() {
  local uid="$1" marker="$2"
  (cd "$ROOT" && SNAPSHOT_SCAN_ACCESS_KEY="$RUSTFS_ACCESS" SNAPSHOT_SCAN_SECRET_KEY="$RUSTFS_SECRET" \
    SNAPSHOT_SCAN_MARKER="$marker" SNAPSHOT_SCAN_VALUE="$VALUE" \
    mise exec "$PYTHON" -- python3 -B "$TRIAL/snapshot_scan.py" "http://127.0.0.1:$SNAPSHOT_PORT" "$SNAPSHOT_BUCKET" "atespaces/$ATESPACE/actors/$uid/") 2>&1
}

summary_field() {
  sed -n "s/.* $1=\([0-9]*\).*/\1/p" <<<"$2" | head -n 1
}

proof_no_value_in_files() {
  local marker rc uid_a uid_b uid_d out summary name uid index objects readable found_in
  local value_hits total
  local -a outputs=()
  marker="marker-$(openssl rand -hex 12)"
  uid_a="$(actor_uid "$ACTOR_A")"
  uid_b="$(actor_uid "$ACTOR_B")"
  uid_d="$(actor_uid "$ACTOR_D")"
  [[ -n "$uid_a" && -n "$uid_b" && -n "$uid_d" ]] || { echo "the UID of a test actor could not be read, so its snapshot prefix is unknown"; return 1; }
  actor_exec "$ACTOR_A" "printf '%s\n' $marker > /tmp/trial-marker" >/dev/null 2>&1 || { echo "the control marker could not be written into actor A"; return 1; }
  for actor in "$ACTOR_A" "$ACTOR_B" "$ACTOR_D"; do
    ate suspend actor "$actor" -a "$ATESPACE" --mode=sync >/dev/null || { echo "actor $actor did not suspend, so no snapshot exists to search"; return 1; }
  done
  rc=0
  search_nodes "$marker" || rc=$?
  [[ $rc -eq 0 ]] || { echo "control failed: the marker was not found in the actor files on the worker nodes (search status $rc)"; return 1; }
  rc=0
  search_nodes "$VALUE" || rc=$?
  [[ $rc -ne 2 ]] || { echo "the search for the value on the worker nodes had errors"; return 1; }
  [[ $rc -eq 1 ]] || { echo "the made-up value was found in an actor file on a worker node"; return 1; }
  snapshot_store || { echo "not proven: the snapshot bucket or the rustfs access could not be read from ate-system"; return 1; }
  forward_snapshot_store || { echo "not proven: the rustfs service did not answer on port $SNAPSHOT_PORT"; return 1; }
  for name in A B D; do
    case "$name" in
      A) uid="$uid_a" ;;
      B) uid="$uid_b" ;;
      D) uid="$uid_d" ;;
    esac
    out="$(scan_snapshots_of "$uid" "$marker")" || { kill "$SNAPSHOT_PID" 2>/dev/null || true; echo "not proven: the snapshot objects of actor $name could not be read: $(tail -n 2 <<<"$out")"; return 1; }
    outputs+=("$out")
  done
  kill "$SNAPSHOT_PID" 2>/dev/null || true
  for index in 0 1 2; do
    summary="$(grep '^summary ' <<<"${outputs[$index]}" | tail -n 1)"
    objects="$(summary_field objects "$summary")"
    readable="$(summary_field readable "$summary")"
    if [[ -z "$objects" || "$objects" == 0 || "$readable" != "$objects" ]]; then
      echo "not proven: the snapshot objects of one test actor could not all be read as the sparse or zstd format ($summary)"
      return 1
    fi
  done
  summary="$(grep '^summary ' <<<"${outputs[0]}" | tail -n 1)"
  [[ "$(summary_field marker_objects "$summary")" -ge 1 ]] || { echo "control failed: the marker was not found in any snapshot object of actor A ($summary)"; return 1; }
  found_in="$(grep 'marker=yes' <<<"${outputs[0]}" | awk '{print $2}' | tr '\n' ' ')"
  value_hits=0
  total=0
  for index in 0 1 2; do
    summary="$(grep '^summary ' <<<"${outputs[$index]}" | tail -n 1)"
    value_hits=$((value_hits + $(summary_field value_objects "$summary")))
    total=$((total + $(summary_field objects "$summary")))
  done
  [[ $value_hits -eq 0 ]] || { echo "the made-up value was found in $value_hits snapshot object(s) of the test actors"; return 1; }
  echo "the marker was found in snapshot object(s) $found_in, and the made-up value was not found in $total snapshot objects of the three test actors or in the worker node files"
}

expect_denied() {
  local label="$1" command="$2" out
  if out="$(role_bao "$command")"; then
    echo "$label was allowed"
    return 1
  fi
  grep -qi 'permission denied' <<<"$out" || { echo "$label failed, but not with permission denied"; return 1; }
}

direct_verdict() {
  local line="$1"
  case "$line" in
    refused:*"$PROVIDER_SERVICE"*)
      echo "the provider refused the call with no client certificate: $line"
      return 0
      ;;
    refused:*)
      echo "the peer that refused the call does not name the provider, so the refusal is not the provider's: $line"
      return 1
      ;;
    accepted:*)
      echo "the provider accepted a call with no client certificate: $line"
      return 1
      ;;
    unreachable*)
      echo "the actor could not open a TLS connection to the provider ($line). The NetworkPolicy credential-provider admits only the egress gateway's pods on port 8443, so the network stopped the call before the provider could refuse it"
      return 1
      ;;
    *)
      echo "the direct call gave no answer: ${line:-none}"
      return 1
      ;;
  esac
}

forged_verdict() {
  local status="$1" leaked="$2" for_second="$3" before="$4" after="$5"
  if [[ "$leaked" == yes ]]; then
    echo "the test server recorded the credential of the second actor, so actor A received it"
    return 1
  fi
  if [[ "$for_second" -ne 0 ]]; then
    echo "the provider made $for_second decision(s) for the second actor, so a request was taken for it"
    return 1
  fi
  if [[ "$after" -le "$before" ]]; then
    echo "the forged request did not reach the provider (actor A answered ${status:-no answer}), so this check shows nothing"
    return 1
  fi
  echo "actor A answered ${status:-none}; the provider made its decision for actor A and none for the second actor; the test server recorded no credential of the second actor"
}

proof_forged_actor_spiffe_gets_no_credential() {
  local before after for_second status leaked rc=0
  before="$(provider_decisions "$UUID_A")" || { echo "the provider log could not be read before the forged request"; return 1; }
  status="$(actor_request "$ACTOR_A" "$RECORDING_URL" placeholder "$RECORDING_HOST" x-ate-actor-spiffe-id "spiffe://substrate-actor.local/actor/$ATESPACE/sandbox-$UUID_C")"
  recorded_bearer_present "$VALUE_C" || rc=$?
  case "$rc" in
    0) leaked=yes ;;
    1) leaked=no ;;
    *) echo "the test server's record could not be read, so the forged request shows nothing"; return 1 ;;
  esac
  after="$(provider_decisions "$UUID_A")" || { echo "the provider log could not be read after the forged request"; return 1; }
  for_second="$(provider_decisions "$UUID_C")" || { echo "the provider log could not be read for the second actor"; return 1; }
  forged_verdict "$status" "$leaked" "$for_second" "$before" "$after"
}

proof_direct_call_refused() {
  local ip line
  ip="$(kc -n "$NS" get svc credential-provider -o jsonpath='{.spec.clusterIP}')"
  [[ -n "$ip" ]] || { echo "the Service credential-provider has no cluster IP, so the direct call cannot be made"; return 1; }
  line="$(actor_exec "$ACTOR_A" "java -cp /app/classes TrialClient direct '$ip:8443'" 2>&1 | grep -E '^(accepted|refused|unreachable)' | tail -n 1 || true)"
  direct_verdict "$line"
}

role_value() {
  local json value
  json="$(role_bao "bao read -format=json $1")" || return 1
  value="$(jq -r '.data.data.value // empty' <<<"$json")"
  [[ -n "$value" ]] || return 1
  printf '%s' "$value"
}

proof_role_scope() {
  local out
  out="$(role_bao 'bao read -format=json secret/data/kore-workers/acme/payments')" || { echo "the role, after a fresh login, cannot read the acme worker path"; return 1; }
  grep -q '"value"' <<<"$out" || { echo "the role's read of the acme worker path returned no value"; return 1; }
  expect_denied "the read of secret/data/acme/probe" 'bao read secret/data/acme/probe' || return 1
  expect_denied "the read of the globex worker path" 'bao read secret/data/kore-workers/globex/payments' || return 1
  expect_denied "the write to the acme worker path" 'printf "%s" "{\"data\":{\"value\":\"probe\"}}" >/tmp/probe.json && bao write secret/data/kore-workers/acme/probe @/tmp/probe.json' || return 1
  echo "after a fresh login each time, the role read the acme worker path, and the read of secret/data/acme/probe, the read of the globex worker path and the write each got permission denied"
}

run_proof() {
  local number="$1" name="$2" fn="$3" detail
  if detail="$("$fn" 2>&1)"; then
    echo "proof $number $name: pass. $detail"
  else
    echo "proof $number $name: fail. $detail"
    FAILED=$((FAILED + 1))
  fi
}

prove() {
  require_kubeconfig
  require_trial_context
  require_ate
  require_registry
  new_work
  require_cluster
  build_actor
  echo "template: create the test actor template (the old one is replaced)"
  ate delete actor-template "$ACTOR_TEMPLATE" -a "$ATESPACE" >/dev/null 2>&1 || true
  render "$MANIFESTS/actor-template.yaml" "$WORK/actor-template.yaml"
  ate create actor-template -f "$WORK/actor-template.yaml" >/dev/null || die "The actor template was not created. Read the error above, then run prove again."
  forward deploy/credential-grants 38081 8080
  forward deploy/recording-api 38082 8080
  RECORDING_URL="http://$(kc -n "$NS" get svc recording-api -o jsonpath='{.spec.clusterIP}')/"
  sleep 2
  local value_json
  value_json="$(role_bao 'bao read -format=json secret/data/kore-workers/acme/payments')" || die "The provider role could not read the worker secret after a fresh login. Check the OpenBao policy, then run prove again."
  VALUE="$(jq -r '.data.data.value // empty' <<<"$value_json")"
  [[ -n "$VALUE" ]] || die "The worker secret read by the provider role has no value field. Check the OpenBao path, then run prove again."
  UUID_A="$(cat /proc/sys/kernel/random/uuid)"
  UUID_B="$(cat /proc/sys/kernel/random/uuid)"
  UUID_D="$(cat /proc/sys/kernel/random/uuid)"
  ACTOR_A="sandbox-$UUID_A"
  ACTOR_B="sandbox-$UUID_B"
  ACTOR_D="sandbox-$UUID_D"
  UUID_C="$(cat /proc/sys/kernel/random/uuid)"
  ACTOR_C="sandbox-$UUID_C"
  create_actor "$ACTOR_A"
  create_actor "$ACTOR_B"
  create_actor "$ACTOR_D"
  create_actor "$ACTOR_C"
  create_policy "$ACTOR_A" "ate-secret://kore/$SUBORG/$GRANT"
  create_policy "$ACTOR_B" "ate-secret://kore/$SUBORG/$GRANT"
  create_policy "$ACTOR_D" "ate-secret://kore/globex/$GRANT"
  create_policy "$ACTOR_C" "ate-secret://kore/$SUBORG/refunds"
  ID_A="$(issue_identity "$UUID_A" "$GRANT")"
  ID_D="$(issue_identity "$UUID_D" "$GRANT")"
  ID_C="$(issue_identity "$UUID_C" refunds)"
  VALUE_C="$(role_value secret/data/kore-workers/acme/refunds)" || die "The provider role could not read the refunds secret of suborg $SUBORG after a fresh login. Check the OpenBao policy, then run prove again."
  run_proof 1 "the actor with the grant gets a value" proof_grant_gets_value
  run_proof 2 "a second actor with no grant is refused" proof_no_grant_refused
  run_proof 8 "a forged SPIFFE ID does not get another actor's credential" proof_forged_actor_spiffe_gets_no_credential
  run_proof 3 "a revoke makes the first actor refused" proof_revoke_refuses
  run_proof 4 "a URI that names another suborg is refused" proof_other_suborg_refused
  run_proof 7 "one test actor cannot reach the other" proof_actor_isolation
  run_proof 5 "the value is not in the actor files or snapshots" proof_no_value_in_files
  run_proof 6 "the provider role reads only below kore-workers" proof_role_scope
  run_proof 9 "a call that skips the gateway is refused by the provider" proof_direct_call_refused
  revoke_identity "$ID_D" >/dev/null || true
  revoke_identity "$ID_C" >/dev/null || true
  delete_trial_actors
  if [[ $FAILED -gt 0 ]]; then
    echo "prove: $FAILED of $PROOF_COUNT proofs failed"
    exit 1
  fi
  echo "prove: all $PROOF_COUNT proofs passed"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  case "${1:-}" in
    install) install ;;
    gateway) gateway ;;
    prove) prove ;;
    *) die "Usage: trial.sh install | gateway | prove. Run install, then prove once the gateway is ready. The gateway step is run only by the identity lead." ;;
  esac
fi
