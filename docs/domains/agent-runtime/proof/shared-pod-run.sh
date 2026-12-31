#!/bin/sh
set -u

CONTEXT=k3d-kore-local
RUN_COMMIT=b5bd7a814df0075d2c83740e5c892f924efb5420
BEFORE_TAG=kore-local/agent-runtime:before-449fcc43
AFTER_TAG=kore-local/agent-runtime:after-b5bd7a81
CONTAINER_PORT=8080
BEFORE_POD=shared-before
AFTER_POD=shared-after
BEFORE_PORT=18081
AFTER_PORT=18082
HEALTH_PATH=/actuator/health/liveness
SANDBOX_PATH='/api/v1/agent-sandboxes?suborg=made-up'
SANDBOX_STATUS_WANTED=401
SANDBOX_CODE_WANTED=CALLER_UNKNOWN
READINESS_PATH=/actuator/health/readiness
SECURITY_CONTEXT='{"allowPrivilegeEscalation":false,"readOnlyRootFilesystem":true,"capabilities":{"drop":["ALL"]}}'
RESOURCES='{"requests":{"cpu":"100m","memory":"384Mi"},"limits":{"memory":"1Gi"}}'
NL=$(printf '\nx')
NL=${NL%x}

ARG_RUN_COMMIT=
ARG_BASE_COMMIT=
ARG_BEFORE_DIGEST=
ARG_AFTER_DIGEST=
ARG_NAMESPACE=
ARG_SLOT_FILE=
ARG_SLOT_LINE=

NS_MADE=0
BEFORE_MADE=0
AFTER_MADE=0
PF_PIDS=
TAGS_MADE=

refuse() {
  printf 'REFUSED %s: %s\n' "$1" "$2"
  exit 1
}

while [ $# -gt 0 ]; do
  if [ $# -lt 2 ]; then
    refuse "arguments" "Missing value for $1. Pass $1 <value> after it."
  fi
  case "$1" in
    --run-commit) ARG_RUN_COMMIT=$2 ;;
    --base-commit) ARG_BASE_COMMIT=$2 ;;
    --before-digest) ARG_BEFORE_DIGEST=$2 ;;
    --after-digest) ARG_AFTER_DIGEST=$2 ;;
    --namespace) ARG_NAMESPACE=$2 ;;
    --slot-file) ARG_SLOT_FILE=$2 ;;
    --slot-line) ARG_SLOT_LINE=$2 ;;
    *) refuse "arguments" "No flag named $1. Run the script with --run-commit, --base-commit, --before-digest, --after-digest, --namespace, --slot-file and --slot-line." ;;
  esac
  shift 2
done

[ -n "$ARG_RUN_COMMIT" ] || refuse "arguments" "Missing argument --run-commit. Pass --run-commit $RUN_COMMIT."
[ -n "$ARG_BASE_COMMIT" ] || refuse "arguments" "Missing argument --base-commit. Pass --base-commit <full commit hash of origin/main>."
[ -n "$ARG_BEFORE_DIGEST" ] || refuse "arguments" "Missing argument --before-digest. Pass --before-digest sha256:<64 hex characters>."
[ -n "$ARG_AFTER_DIGEST" ] || refuse "arguments" "Missing argument --after-digest. Pass --after-digest sha256:<64 hex characters>."
[ -n "$ARG_NAMESPACE" ] || refuse "arguments" "Missing argument --namespace. Pass --namespace <a namespace that does not exist yet>."
[ -n "$ARG_SLOT_FILE" ] || refuse "arguments" "Missing argument --slot-file. Pass --slot-file <the file that holds the slot line>."
[ -n "$ARG_SLOT_LINE" ] || refuse "arguments" "Missing argument --slot-line. Pass --slot-line <the exact line the slot file holds>."

CONTEXTS=$(kubectl --context "$CONTEXT" config get-contexts -o name) || refuse "check 1 kubectl context" "kubectl could not list the kubeconfig contexts. Read the kubectl error above, then run again."
printf '%s\n' "$CONTEXTS" | grep -F -x -q -- "$CONTEXT" || refuse "check 1 kubectl context" "The kubeconfig has no context named $CONTEXT. Run kubectl config get-contexts to list the contexts, add $CONTEXT, then run again."
printf 'PASS check 1 kubectl context is %s\n' "$CONTEXT"

[ "$ARG_RUN_COMMIT" = "$RUN_COMMIT" ] || refuse "check 2 run commit" "--run-commit is $ARG_RUN_COMMIT, not $RUN_COMMIT. Pass --run-commit $RUN_COMMIT."
printf 'PASS check 2 run commit is %s\n' "$RUN_COMMIT"

NS_ANSWER=$(kubectl --context "$CONTEXT" get namespace "$ARG_NAMESPACE" 2>&1 >/dev/null)
NS_RC=$?
if [ "$NS_RC" -eq 0 ]; then
  refuse "check 3 namespace" "Namespace $ARG_NAMESPACE already exists. Pass a namespace that does not exist yet. This script never removes a namespace."
fi
printf '%s\n' "$NS_ANSWER" | grep -q NotFound || refuse "check 3 namespace" "kubectl get namespace $ARG_NAMESPACE failed with exit $NS_RC and no NotFound answer. Fix the cluster access, then run again."
printf 'PASS check 3 namespace %s does not exist yet\n' "$ARG_NAMESPACE"

[ -r "$ARG_SLOT_FILE" ] || refuse "check 4 slot" "The slot file $ARG_SLOT_FILE cannot be read. Pass --slot-file with the file that holds the slot line."
grep -F -q -- "$ARG_SLOT_LINE" "$ARG_SLOT_FILE" || refuse "check 4 slot" "The slot file $ARG_SLOT_FILE does not hold the slot line. Pass --slot-line with the exact line it holds."
printf 'PASS check 4 slot line is in %s\n' "$ARG_SLOT_FILE"

load_image() {
  docker tag "$1" "$2" || refuse "image load" "docker could not tag image id $1 as $2. Read the docker error above, then run again."
  TAGS_MADE="$TAGS_MADE $2"
  TAG_ID=$(docker image inspect "$2" --format '{{.Id}}') || refuse "image load" "docker image inspect $2 failed. Read the docker error above, then run again."
  [ "$TAG_ID" = "$1" ] || refuse "image load" "The tag $2 holds image id $TAG_ID, not $1. Pass the full image id that docker image inspect $2 prints, then run again."
  k3d image import "$2" -c kore-local || refuse "image load" "k3d could not load $2 into kore-local. Read the k3d error above, then run again."
  printf 'PASS image load %s into kore-local\n' "$2"
}

pod_manifest() {
  cat <<EOF
{"apiVersion":"v1","kind":"Pod","metadata":{"name":"$1","labels":{"app":"shared-pod-run"}},"spec":{
"restartPolicy":"Never","automountServiceAccountToken":false,
"securityContext":{"runAsNonRoot":true,"seccompProfile":{"type":"RuntimeDefault"}},
"containers":[{"name":"service","image":"$2","imagePullPolicy":"Never","env":[{"name":"OTEL_SDK_DISABLED","value":"true"}],"ports":[{"containerPort":$CONTAINER_PORT}],
"startupProbe":{"httpGet":{"path":"$HEALTH_PATH","port":$CONTAINER_PORT},"periodSeconds":5,"failureThreshold":60},
"readinessProbe":{"httpGet":{"path":"$HEALTH_PATH","port":$CONTAINER_PORT},"periodSeconds":5},
"securityContext":$SECURITY_CONTEXT,"resources":$RESOURCES,
"volumeMounts":[{"name":"tmp","mountPath":"/tmp"}]}],
"volumes":[{"name":"tmp","emptyDir":{}}]}}
EOF
}

cleanup() {
  for PF in $PF_PIDS; do
    kill "$PF" 2>/dev/null
  done
  if [ "$BEFORE_MADE" = 1 ]; then
    remove_pod "$BEFORE_POD"
  fi
  if [ "$AFTER_MADE" = 1 ]; then
    remove_pod "$AFTER_POD"
  fi
  remove_tag "$BEFORE_TAG"
  remove_tag "$AFTER_TAG"
  if [ "$NS_MADE" = 1 ]; then
    read_back
  fi
}

remove_pod() {
  LOG_DIR="$HOME/lanes/private/shared-pod-run-logs/$ARG_NAMESPACE"
  mkdir -p "$LOG_DIR"
  kubectl --context "$CONTEXT" logs "$1" --namespace "$ARG_NAMESPACE" > "$LOG_DIR/$1.logs" 2>&1
  kubectl --context "$CONTEXT" describe pod "$1" --namespace "$ARG_NAMESPACE" > "$LOG_DIR/$1.describe" 2>&1
  if kubectl --context "$CONTEXT" delete pod "$1" --namespace "$ARG_NAMESPACE" --ignore-not-found >/dev/null; then
    printf 'REMOVED pod %s\n' "$1"
  else
    printf 'REMOVE FAILED pod %s. Run kubectl --context %s delete pod %s --namespace %s by hand.\n' "$1" "$CONTEXT" "$1" "$ARG_NAMESPACE"
  fi
}

remove_tag() {
  case " $TAGS_MADE " in
    *" $1 "*) ;;
    *) printf 'NOT TAGGED %s: this run made no tag of that name, so it removes nothing.\n' "$1"; return ;;
  esac
  if docker rmi "$1" >/dev/null; then
    printf 'REMOVED tag %s\n' "$1"
  else
    printf 'REMOVE FAILED tag %s. Run docker rmi %s by hand.\n' "$1" "$1"
  fi
}

read_back() {
  REMAINING=$(kubectl --context "$CONTEXT" get all --namespace "$ARG_NAMESPACE" -o name 2>/dev/null) || {
    printf 'READ BACK FAILED in %s. Run kubectl --context %s get all --namespace %s by hand.\n' "$ARG_NAMESPACE" "$CONTEXT" "$ARG_NAMESPACE"
    return
  }
  set -- $REMAINING
  if [ $# -eq 0 ]; then
    printf 'remaining in %s: none\n' "$ARG_NAMESPACE"
  else
    printf 'remaining in %s: %s\n' "$ARG_NAMESPACE" "$*"
  fi
}

fetch() {
  FETCH_OUT=$(curl --silent --show-error --retry 30 --retry-delay 1 --retry-connrefused --write-out "$NL%{http_code}" "http://127.0.0.1:$1$2")
  FETCH_RC=$?
  FETCH_STATUS=${FETCH_OUT##*"$NL"}
  FETCH_BODY=${FETCH_OUT%"$NL"*}
  set -- $(printf '%s' "$FETCH_BODY" | sha256sum)
  FETCH_DIGEST=$1
}

call_pod() {
  POD=$1
  PORT=$2

  fetch "$PORT" "$HEALTH_PATH"
  [ "$FETCH_RC" -eq 0 ] || refuse "health call" "The health call to $POD failed with curl exit $FETCH_RC. Run kubectl logs $POD --namespace $ARG_NAMESPACE, then run again."
  [ "$FETCH_STATUS" = 200 ] || refuse "health call" "The health call to $POD answered $FETCH_STATUS, not 200. Run kubectl logs $POD --namespace $ARG_NAMESPACE to read why."
  printf 'health call %s status=%s sha256=%s\n' "$POD" "$FETCH_STATUS" "$FETCH_DIGEST"
  POD_RESULT="$FETCH_STATUS $FETCH_DIGEST"

  fetch "$PORT" "$SANDBOX_PATH"
  [ "$FETCH_RC" -eq 0 ] || refuse "sandbox call without token" "The sandbox call to $POD failed with curl exit $FETCH_RC. Run kubectl logs $POD --namespace $ARG_NAMESPACE, then run again."
  [ "$FETCH_STATUS" = "$SANDBOX_STATUS_WANTED" ] || refuse "sandbox call without token" "The sandbox call to $POD answered $FETCH_STATUS, not $SANDBOX_STATUS_WANTED."
  SANDBOX_CODE=$(printf '%s' "$FETCH_BODY" | tr -d '\n' | sed -n 's/.*"code":"\([^"]*\)".*/\1/p')
  [ -n "$SANDBOX_CODE" ] || refuse "sandbox call without token" "The sandbox call to $POD answered $FETCH_STATUS with no code field. Run curl http://127.0.0.1:$PORT$SANDBOX_PATH by hand to read the body."
  printf 'sandbox call %s status=%s code=%s\n' "$POD" "$FETCH_STATUS" "$SANDBOX_CODE"
  POD_RESULT="$POD_RESULT $FETCH_STATUS $SANDBOX_CODE"

  fetch "$PORT" "$READINESS_PATH"
  [ "$FETCH_RC" -eq 0 ] || refuse "readiness call" "The readiness call to $POD failed with curl exit $FETCH_RC. Run kubectl logs $POD --namespace $ARG_NAMESPACE, then run again."
  printf 'readiness call %s status=%s\n' "$POD" "$FETCH_STATUS"
  if [ "$FETCH_STATUS" = 503 ]; then
    REASON=$(printf '%s' "$FETCH_BODY" | tr '\n' ' ')
    printf 'readiness of %s answered 503: %s\n' "$POD" "${REASON:-no body}"
  fi
  POD_RESULT="$POD_RESULT $FETCH_STATUS"
}

check_restarts() {
  RESTARTS=$(kubectl --context "$CONTEXT" get pod "$1" --namespace "$ARG_NAMESPACE" -o 'jsonpath={.status.containerStatuses[0].restartCount}') || refuse "restart count" "kubectl get pod $1 failed. Read the kubectl error above, then run again."
  [ "$RESTARTS" = 0 ] || refuse "restart count" "$1 restarted $RESTARTS time(s), not 0."
  printf 'restart count %s = %s\n' "$1" "$RESTARTS"
}

server_node() {
  NODE_LIST=$(k3d node list) || refuse "node name" "k3d node list failed. Read the k3d error above, then run again."
  NODE=$(printf '%s\n' "$NODE_LIST" | awk '$2 == "server" && $3 == "kore-local" { print $1 }')
  case "$NODE" in
    '') refuse "node name" "k3d node list holds no server node of kore-local. Run k3d node list to read the nodes, then run again." ;;
    *"$NL"*) refuse "node name" "k3d node list holds more than one server node of kore-local. Run k3d node list to read the nodes, then run again." ;;
  esac
}

check_image_id() {
  server_node
  NODE_JSON=$(docker exec "$NODE" crictl inspecti -o json "$2") || refuse "image id on the node" "docker exec $NODE crictl inspecti -o json $2 failed. Read the docker error above, then run again."
  NODE_ID=$(printf '%s\n' "$NODE_JSON" | jq -er '.status.id') || refuse "image id on the node" "The crictl output for $2 on $NODE has no status.id. Run docker exec $NODE crictl inspecti -o json $2 to read it."
  NODE_DIGESTS=$(printf '%s\n' "$NODE_JSON" | jq -r '(.status.repoDigests // [])[]') || refuse "image id on the node" "The crictl output for $2 on $NODE does not parse. Run docker exec $NODE crictl inspecti -o json $2 to read it."
  IMAGE_ID=$(kubectl --context "$CONTEXT" get pod "$1" --namespace "$ARG_NAMESPACE" -o 'jsonpath={.status.containerStatuses[0].imageID}') || refuse "image id of the pod" "kubectl get pod $1 failed. Read the kubectl error above, then run again."
  printf 'image id of %s: docker=%s node=%s pod=%s\n' "$1" "$3" "$NODE_ID" "$IMAGE_ID"
  [ "$NODE_ID" = "$3" ] || refuse "image id on the node" "The node holds $2 with status.id $NODE_ID, not the Docker id $3. Run docker exec $NODE crictl inspecti -o json $2 to read why."
  if [ "$IMAGE_ID" != "$NODE_ID" ] && ! printf '%s\n' "$NODE_DIGESTS" | grep -F -x -q -- "$IMAGE_ID"; then
    refuse "image id of the pod" "pod/$1 runs image id $IMAGE_ID, which is neither the status.id $NODE_ID nor a repoDigest of $2 on $NODE. Run kubectl describe pod $1 --namespace $ARG_NAMESPACE to read why."
  fi
}

check_logs() {
  LOGS=$(kubectl --context "$CONTEXT" logs "$1" --namespace "$ARG_NAMESPACE") || refuse "log error lines" "kubectl logs $1 failed. Read the kubectl error above, then run again."
  ERROR_LINES=$(printf '%s\n' "$LOGS" | grep -c -w ERROR)
  case "$ERROR_LINES" in
    0) ;;
    '') refuse "log error lines" "The ERROR count of $1 could not be read. Run kubectl logs $1 --namespace $ARG_NAMESPACE by hand." ;;
    *) refuse "log error lines" "$1 holds $ERROR_LINES line(s) with ERROR. Run kubectl logs $1 --namespace $ARG_NAMESPACE to read them." ;;
  esac
  printf 'log error lines %s = %s\n' "$1" "$ERROR_LINES"
  AOT_LINES=$(printf '%s\n' "$LOGS" | grep -c -F '[error][aot]')
  printf 'log lines with [error][aot] %s = %s\n' "$1" "$AOT_LINES"
}

trap cleanup EXIT
trap 'exit 1' HUP INT TERM

load_image "$ARG_BEFORE_DIGEST" "$BEFORE_TAG"
load_image "$ARG_AFTER_DIGEST" "$AFTER_TAG"

kubectl --context "$CONTEXT" create namespace "$ARG_NAMESPACE" >/dev/null || refuse "namespace create" "kubectl create namespace $ARG_NAMESPACE failed. Read the kubectl error above, then run again."
NS_MADE=1

pod_manifest "$BEFORE_POD" "$BEFORE_TAG" | kubectl --context "$CONTEXT" create --namespace "$ARG_NAMESPACE" -f - >/dev/null || refuse "pod make" "kubectl create of pod $BEFORE_POD failed. Read the kubectl error above, then run again."
BEFORE_MADE=1
pod_manifest "$AFTER_POD" "$AFTER_TAG" | kubectl --context "$CONTEXT" create --namespace "$ARG_NAMESPACE" -f - >/dev/null || refuse "pod make" "kubectl create of pod $AFTER_POD failed. Read the kubectl error above, then run again."
AFTER_MADE=1
printf 'PASS pod make %s and %s in %s with the same settings\n' "$BEFORE_POD" "$AFTER_POD" "$ARG_NAMESPACE"

kubectl --context "$CONTEXT" wait --for=condition=Ready "pod/$BEFORE_POD" --namespace "$ARG_NAMESPACE" --timeout=360s >/dev/null || refuse "pod ready" "pod/$BEFORE_POD did not become Ready. Run kubectl describe pod $BEFORE_POD --namespace $ARG_NAMESPACE to read why."
check_image_id "$BEFORE_POD" "$BEFORE_TAG" "$ARG_BEFORE_DIGEST"
kubectl --context "$CONTEXT" wait --for=condition=Ready "pod/$AFTER_POD" --namespace "$ARG_NAMESPACE" --timeout=360s >/dev/null || refuse "pod ready" "pod/$AFTER_POD did not become Ready. Run kubectl describe pod $AFTER_POD --namespace $ARG_NAMESPACE to read why."
check_image_id "$AFTER_POD" "$AFTER_TAG" "$ARG_AFTER_DIGEST"

kubectl --context "$CONTEXT" port-forward --namespace "$ARG_NAMESPACE" "pod/$BEFORE_POD" "$BEFORE_PORT:$CONTAINER_PORT" >/dev/null 2>&1 &
PF_PIDS="$PF_PIDS $!"
kubectl --context "$CONTEXT" port-forward --namespace "$ARG_NAMESPACE" "pod/$AFTER_POD" "$AFTER_PORT:$CONTAINER_PORT" >/dev/null 2>&1 &
PF_PIDS="$PF_PIDS $!"

call_pod "$BEFORE_POD" "$BEFORE_PORT"
BEFORE_RESULT=$POD_RESULT
call_pod "$AFTER_POD" "$AFTER_PORT"
AFTER_RESULT=$POD_RESULT

set -- $BEFORE_RESULT
B_HEALTH_STATUS=$1; B_HEALTH_DIGEST=$2; B_SANDBOX_STATUS=$3; B_SANDBOX_CODE=$4; B_READINESS_STATUS=$5
set -- $AFTER_RESULT
A_HEALTH_STATUS=$1; A_HEALTH_DIGEST=$2; A_SANDBOX_STATUS=$3; A_SANDBOX_CODE=$4; A_READINESS_STATUS=$5

[ "$B_HEALTH_STATUS $B_HEALTH_DIGEST" = "$A_HEALTH_STATUS $A_HEALTH_DIGEST" ] || refuse "status and body match" "The health call differs between $BEFORE_POD and $AFTER_POD in status or body."
[ "$B_SANDBOX_STATUS $B_SANDBOX_CODE" = "$A_SANDBOX_STATUS $A_SANDBOX_CODE" ] || refuse "status and code match" "The sandbox call without token differs between $BEFORE_POD and $AFTER_POD in status or code."
[ "$B_SANDBOX_CODE" = "$SANDBOX_CODE_WANTED" ] || refuse "sandbox code" "The sandbox call to $BEFORE_POD and $AFTER_POD answered code $B_SANDBOX_CODE, not $SANDBOX_CODE_WANTED. Run curl http://127.0.0.1:$BEFORE_PORT$SANDBOX_PATH by hand to read the body."
[ "$B_READINESS_STATUS" = "$A_READINESS_STATUS" ] || refuse "status match" "The readiness call differs between $BEFORE_POD and $AFTER_POD in status."
printf 'PASS status and body match on the health call, status and code match on the sandbox call, status match on the readiness call\n'

check_restarts "$BEFORE_POD"
check_restarts "$AFTER_POD"
check_logs "$BEFORE_POD"
check_logs "$AFTER_POD"

printf 'PASS shared pod run at base %s: both pods answer the same on three calls, restart count 0, no ERROR line.\n' "$ARG_BASE_COMMIT"
exit 0
