#!/bin/sh
set -u

case "$0" in
  */*) TEST_DIR=${0%/*} ;;
  *) TEST_DIR=. ;;
esac
SCRIPT="$TEST_DIR/shared-pod-run.sh"

STUB_DIR=$(mktemp -d) || exit 1
trap 'rm -rf "$STUB_DIR"' EXIT
STUB_CALLS=$STUB_DIR/calls.txt
export STUB_CALLS

RUN_COMMIT=237715f6ab133c46c9df7be24cb4806b09fe3bf2
BASE_COMMIT=449fcc43bb75f54c2d3cb7b5509810108982e499
BEFORE_DIGEST=sha256:$(printf '%064d' 1)
AFTER_DIGEST=sha256:$(printf '%064d' 2)
export STUB_BEFORE_DIGEST=$BEFORE_DIGEST STUB_AFTER_DIGEST=$AFTER_DIGEST
NAMESPACE=shared-pod-proof
SLOT_LINE="slot 7 is held by the proof"
SLOT_FILE=$STUB_DIR/slots.txt

write_file() {
  while IFS= read -r LINE; do
    printf '%s\n' "$LINE"
  done > "$1"
}

write_file "$STUB_DIR/kubectl" <<'STUB'
#!/bin/sh
printf 'kubectl %s\n' "$*" >> "$STUB_CALLS"
case "$1" in
  config)
    printf '%s\n' "${STUB_CONTEXT:-k3d-kore-local}"
    ;;
  get)
    case "$2" in
      namespace)
        if [ "${STUB_NS_EXISTS:-0}" = 1 ]; then
          printf '%s\n' "$3 Active"
          exit 0
        fi
        printf '%s\n' "Error from server (NotFound): namespaces \"$3\" not found" >&2
        exit 1
        ;;
      all)
        printf '%s\n' "${STUB_REMAINING:-}"
        ;;
      pod)
        case "$*" in
          *imageID*)
            if [ "$3" = shared-after ]; then
              printf '%s\n' "${STUB_AFTER_IMAGE_ID:-ghcr.io/corekraft/agent-runtime/service@$STUB_AFTER_DIGEST}"
            else
              printf '%s\n' "${STUB_BEFORE_IMAGE_ID:-ghcr.io/corekraft/agent-runtime/service@$STUB_BEFORE_DIGEST}"
            fi
            ;;
          *)
            printf '%s\n' "${STUB_RESTARTS:-0}"
            ;;
        esac
        ;;
    esac
    ;;
  create)
    if [ "$2" = namespace ]; then
      exit 0
    fi
    MANIFEST=$(cat | tr -d '\n')
    printf 'manifest %s\n' "$MANIFEST" >> "$STUB_CALLS"
    case "$MANIFEST" in
      *"\"name\":\"${STUB_RUN_FAIL_POD:-none}\""*)
        printf '%s\n' "error: the stub refuses the manifest of ${STUB_RUN_FAIL_POD}" >&2
        exit 1
        ;;
    esac
    ;;
  logs)
    printf '%s\n' "${STUB_LOGS:-started}"
    ;;
esac
exit 0
STUB

write_file "$STUB_DIR/curl" <<'STUB'
#!/bin/sh
FORMAT='%{http_code}'
PREVIOUS=''
URL=''
for ARG in "$@"; do
  if [ "$PREVIOUS" = --write-out ]; then
    FORMAT=$ARG
  fi
  PREVIOUS=$ARG
  URL=$ARG
done
printf 'curl %s\n' "$URL" >> "$STUB_CALLS"
REST=${URL#http://}
HOSTPORT=${REST%%/*}
PORT=${HOSTPORT##*:}
PATH_PART=/${REST#*/}
PATH_PART=${PATH_PART%%'?'*}
BODY='{"status":"UP"}'
STATUS=200
case "$PATH_PART" in
  /api/v1/agent-sandboxes)
    BODY='{"code":"CALLER_UNKNOWN"}'
    STATUS=401
    ;;
  /actuator/health/readiness)
    BODY='{"flags":"off"}'
    ;;
esac
if [ "$PORT" = 18081 ]; then
  case "$PATH_PART" in
    /api/v1/agent-sandboxes)
      if [ -n "${STUB_BEFORE_SANDBOX_BODY:-}" ]; then BODY=$STUB_BEFORE_SANDBOX_BODY; fi
      ;;
  esac
fi
if [ "$PORT" = 18082 ]; then
  case "$PATH_PART" in
    /api/v1/agent-sandboxes)
      if [ -n "${STUB_AFTER_SANDBOX_STATUS:-}" ]; then STATUS=$STUB_AFTER_SANDBOX_STATUS; fi
      if [ -n "${STUB_AFTER_SANDBOX_BODY:-}" ]; then BODY=$STUB_AFTER_SANDBOX_BODY; fi
      ;;
    /actuator/health/readiness)
      if [ -n "${STUB_AFTER_OTHER_STATUS:-}" ]; then STATUS=$STUB_AFTER_OTHER_STATUS; fi
      ;;
  esac
fi
PRE=${FORMAT%%'%{http_code}'*}
POST=${FORMAT#*'%{http_code}'}
printf '%s%s%s%s' "$BODY" "$PRE" "$STATUS" "$POST"
STUB

write_file "$STUB_DIR/k3d" <<'STUB'
#!/bin/sh
printf 'k3d %s\n' "$*" >> "$STUB_CALLS"
if [ "${STUB_K3D_FAIL:-0}" = 1 ]; then
  printf '%s\n' "error: the stub refuses the image load" >&2
  exit 1
fi
exit 0
STUB

chmod +x "$STUB_DIR/kubectl" "$STUB_DIR/curl" "$STUB_DIR/k3d"
write_file "$SLOT_FILE" <<'SLOTS'
slot 7 is held by the proof
SLOTS

PASSED=0
FAILED=0

pass() {
  PASSED=$((PASSED + 1))
  printf 'ok - %s\n' "$1"
}

fail() {
  FAILED=$((FAILED + 1))
  printf 'not ok - %s: %s\n' "$1" "$2"
}

expect_rc() {
  if [ "$RC" -eq "$2" ]; then pass "$1"; else fail "$1" "exit $RC, expected $2"; fi
}

expect_out() {
  if printf '%s\n' "$OUT" | grep -F -q -- "$2"; then pass "$1"; else fail "$1" "output lacks: $2"; fi
}

expect_no_out() {
  if printf '%s\n' "$OUT" | grep -F -q -- "$2"; then fail "$1" "output holds: $2"; else pass "$1"; fi
}

expect_call() {
  if grep -F -q -- "$2" "$STUB_CALLS"; then pass "$1"; else fail "$1" "no call holds: $2"; fi
}

expect_no_call() {
  if grep -F -q -- "$2" "$STUB_CALLS"; then fail "$1" "a call holds: $2"; else pass "$1"; fi
}

expect_call_pair() {
  if grep -F -- "$2" "$STUB_CALLS" | grep -F -q -- "$3"; then pass "$1"; else fail "$1" "no call holds $2 and $3"; fi
}

expect_no_calls() {
  if [ -s "$STUB_CALLS" ]; then fail "$1" "the stubs were called"; else pass "$1"; fi
}

reset_env() {
  unset STUB_CONTEXT STUB_NS_EXISTS STUB_RESTARTS STUB_LOGS STUB_REMAINING STUB_RUN_FAIL_POD STUB_AFTER_OTHER_STATUS STUB_AFTER_SANDBOX_STATUS STUB_AFTER_SANDBOX_BODY STUB_BEFORE_SANDBOX_BODY STUB_K3D_FAIL STUB_BEFORE_IMAGE_ID STUB_AFTER_IMAGE_ID
  : > "$STUB_CALLS"
}

reset_args() {
  ARG_RUN_COMMIT=$RUN_COMMIT
  ARG_BASE_COMMIT=$BASE_COMMIT
  ARG_BEFORE_DIGEST=$BEFORE_DIGEST
  ARG_AFTER_DIGEST=$AFTER_DIGEST
  ARG_NAMESPACE=$NAMESPACE
  ARG_SLOT_FILE=$SLOT_FILE
  ARG_SLOT_LINE=$SLOT_LINE
}

run_script() {
  OUT=$(PATH="$STUB_DIR:$PATH" sh "$SCRIPT" "$@" 2>&1)
  RC=$?
}

run_valid() {
  run_script --run-commit "$ARG_RUN_COMMIT" --base-commit "$ARG_BASE_COMMIT" --before-digest "$ARG_BEFORE_DIGEST" --after-digest "$ARG_AFTER_DIGEST" --namespace "$ARG_NAMESPACE" --slot-file "$ARG_SLOT_FILE" --slot-line "$ARG_SLOT_LINE"
}

reset_env
reset_args
run_script --base-commit "$BASE_COMMIT" --before-digest "$BEFORE_DIGEST" --after-digest "$AFTER_DIGEST" --namespace "$NAMESPACE" --slot-file "$SLOT_FILE" --slot-line "$SLOT_LINE"
expect_rc "refuses a missing run commit argument" 1
expect_out "names the missing run commit argument" "Missing argument --run-commit"
expect_no_calls "makes no cluster call before a missing argument"

reset_env
reset_args
run_script --run-commit "$RUN_COMMIT" --base-commit "$BASE_COMMIT" --before-digest "$BEFORE_DIGEST" --after-digest "$AFTER_DIGEST" --namespace "$NAMESPACE" --slot-file "$SLOT_FILE" --slot-line
expect_rc "refuses a flag with no value" 1
expect_out "names the flag with no value" "Missing value for --slot-line"

reset_env
reset_args
export STUB_CONTEXT=kind-kore-local
run_valid
expect_rc "refuses a context other than k3d-kore-local" 1
expect_out "names check 1 for the context" "REFUSED check 1 kubectl context"
expect_no_call "creates no namespace after a wrong context" "kubectl create namespace"

reset_env
reset_args
ARG_RUN_COMMIT=1234567890123456789012345678901234567890
run_valid
expect_rc "refuses a run commit other than the pinned one" 1
expect_out "names check 2 for the run commit" "REFUSED check 2 run commit"
expect_no_call "creates no namespace after a wrong run commit" "kubectl create namespace"

reset_env
reset_args
export STUB_NS_EXISTS=1
run_valid
expect_rc "refuses a namespace that already exists" 1
expect_out "names check 3 for the namespace" "REFUSED check 3 namespace"
expect_no_call "creates no pod in an existing namespace" "kubectl create --namespace"
expect_no_call "removes nothing in an existing namespace" "kubectl delete"

reset_env
reset_args
ARG_SLOT_LINE="slot 9 is held by someone else"
run_valid
expect_rc "refuses a slot line the slot file does not hold" 1
expect_out "names check 4 for the slot line" "REFUSED check 4 slot"

reset_env
reset_args
ARG_SLOT_FILE=$STUB_DIR/missing-slots.txt
run_valid
expect_rc "refuses a slot file that cannot be read" 1
expect_out "says the slot file cannot be read" "cannot be read"

reset_env
reset_args
export STUB_CONTEXT=kind-kore-local
ARG_RUN_COMMIT=1234567890123456789012345678901234567890
export STUB_NS_EXISTS=1
run_valid
expect_rc "stops at the first failed check" 1
expect_out "reports check 1 and not the later checks" "REFUSED check 1 kubectl context"
expect_no_out "does not reach check 2 after check 1 fails" "check 2"
expect_no_out "does not reach check 3 after check 1 fails" "check 3"
if [ "$(printf '%s\n' "$OUT" | grep -c -F REFUSED)" = 1 ]; then pass "prints one refusal line"; else fail "prints one refusal line" "more than one REFUSED line"; fi

reset_env
reset_args
run_valid
expect_rc "passes the four checks and the pod proof" 0
expect_out "prints the proof line at the base" "PASS shared pod run at base $BASE_COMMIT"
expect_out "reads back the namespace with no objects left" "remaining in $NAMESPACE: none"
expect_no_call "runs no kubectl run" "kubectl run"
expect_call "creates the pods from a manifest in the namespace" "kubectl create --namespace $NAMESPACE -f -"
expect_call_pair "creates the before pod from the before digest" '"name":"shared-before"' "service@$BEFORE_DIGEST"
expect_call_pair "creates the after pod from the after digest" '"name":"shared-after"' "service@$AFTER_DIGEST"
if [ "$(grep -c -F -- '"imagePullPolicy":"IfNotPresent"' "$STUB_CALLS")" = 2 ]; then pass "both pods use an image the node holds"; else fail "both pods use an image the node holds" "a pod may pull its image"; fi
expect_call_pair "the before pod does not escalate privilege" '"name":"shared-before"' '"allowPrivilegeEscalation":false'
expect_call_pair "the before pod drops all capabilities" '"name":"shared-before"' '"capabilities":{"drop":["ALL"]}'
expect_call_pair "the before pod has a read-only root filesystem" '"name":"shared-before"' '"readOnlyRootFilesystem":true'
expect_call_pair "the before pod sets a memory limit" '"name":"shared-before"' '"limits":{"memory":"1Gi"}'
expect_call_pair "the after pod does not escalate privilege" '"name":"shared-after"' '"allowPrivilegeEscalation":false'
expect_call_pair "the after pod drops all capabilities" '"name":"shared-after"' '"capabilities":{"drop":["ALL"]}'
expect_call_pair "the after pod has a read-only root filesystem" '"name":"shared-after"' '"readOnlyRootFilesystem":true'
expect_call_pair "the after pod sets a memory limit" '"name":"shared-after"' '"limits":{"memory":"1Gi"}'
expect_call "calls the health path on the before pod" "curl http://127.0.0.1:18081/actuator/health/liveness"
expect_call "calls the sandbox path with the suborg query on the after pod" "curl http://127.0.0.1:18082/api/v1/agent-sandboxes?suborg=made-up"
expect_call_pair "reads the image id of the before pod after it is ready" "kubectl get pod shared-before" "imageID"
expect_call_pair "reads the image id of the after pod after it is ready" "kubectl get pod shared-after" "imageID"
expect_call_pair "loads the before image into the node by digest" "k3d image import" "service@$BEFORE_DIGEST"
expect_call_pair "loads the after image into the node by digest" "k3d image import" "service@$AFTER_DIGEST"
expect_call "removes the before pod by name" "kubectl delete pod shared-before"
expect_call "removes the after pod by name" "kubectl delete pod shared-after"
expect_no_call "never removes the namespace" "kubectl delete namespace"
expect_call_pair "the before pod turns the telemetry exporter off" '"name":"shared-before"' '{"name":"OTEL_SDK_DISABLED","value":"true"}'
expect_call_pair "the after pod turns the telemetry exporter off" '"name":"shared-after"' '{"name":"OTEL_SDK_DISABLED","value":"true"}'
if [ "$(grep -c -F -- '{"name":"OTEL_SDK_DISABLED","value":"true"}' "$STUB_CALLS")" = 2 ]; then pass "both pods set the telemetry exporter off the same way"; else fail "both pods set the telemetry exporter off the same way" "a pod lacks OTEL_SDK_DISABLED=true"; fi

reset_env
reset_args
export STUB_AFTER_OTHER_STATUS=503
run_valid
expect_rc "refuses a second pod that answers another readiness status" 1
expect_out "names the readiness status check" "REFUSED status match"
expect_out "names the readiness call" "The readiness call differs"
expect_out "prints the reason of the 503 in one line" 'readiness of shared-after answered 503: {"flags":"off"}'
expect_call "removes the pods after a status difference" "kubectl delete pod shared-after"

reset_env
reset_args
export STUB_AFTER_SANDBOX_STATUS=500
run_valid
expect_rc "refuses a second pod whose sandbox call is not 401" 1
expect_out "names the sandbox call without a token" "REFUSED sandbox call without token"
expect_out "gives the status of the second pod" "answered 500, not 401"

reset_env
reset_args
export STUB_AFTER_SANDBOX_BODY='{"code":"CALLER_UNKNOWN","message":"request req-2 at 2026-12-31T10:00:00Z was refused"}'
run_valid
expect_rc "passes a sandbox body that differs only in its message and time" 0
expect_out "prints the proof line when only the message differs" "PASS shared pod run at base $BASE_COMMIT"

reset_env
reset_args
export STUB_AFTER_SANDBOX_BODY='{"code":"SUBORG_UNKNOWN","message":"no suborg"}'
run_valid
expect_rc "refuses a sandbox call whose code differs" 1
expect_out "names the sandbox status and code check" "REFUSED status and code match"
expect_out "names the sandbox call with the differing code" "The sandbox call without token differs"

reset_env
reset_args
export STUB_BEFORE_SANDBOX_BODY='{"code":"SUBORG_UNKNOWN","message":"no suborg"}'
export STUB_AFTER_SANDBOX_BODY='{"code":"SUBORG_UNKNOWN","message":"no suborg"}'
run_valid
expect_rc "refuses a sandbox code that both pods agree on but that is not CALLER_UNKNOWN" 1
expect_out "names the sandbox code check" "REFUSED sandbox code"
expect_out "names the wanted code CALLER_UNKNOWN in the refusal" "not CALLER_UNKNOWN"
expect_call "removes the after pod after a sandbox code refusal" "kubectl delete pod shared-after"

reset_env
reset_args
export STUB_AFTER_SANDBOX_BODY='{"message":"no code field"}'
run_valid
expect_rc "refuses a sandbox body with no code field" 1
expect_out "names the sandbox call without a token" "REFUSED sandbox call without token"
expect_out "says the body has no code field" "no code field"

reset_env
reset_args
export STUB_AFTER_IMAGE_ID="ghcr.io/corekraft/agent-runtime/service@sha256:$(printf '%064d' 9)"
run_valid
expect_rc "refuses a pod whose image id is not its digest" 1
expect_out "names the image id check" "REFUSED image id"
expect_out "names the pod with the other image id" "pod/shared-after runs image id"
expect_call "removes the pods after an image id difference" "kubectl delete pod shared-after"

reset_env
reset_args
export STUB_K3D_FAIL=1
run_valid
expect_rc "refuses when an image cannot be loaded into the node" 1
expect_out "names the image load check" "REFUSED image load"
expect_no_call "makes no namespace after a failed image load" "kubectl create namespace"
expect_no_call "makes no pod after a failed image load" "kubectl create --namespace"

reset_env
reset_args
export STUB_RESTARTS=1
run_valid
expect_rc "refuses a restart count above 0" 1
expect_out "names the restart count check" "REFUSED restart count"
expect_call "removes the pods after a restart" "kubectl delete pod shared-before"

reset_env
reset_args
export STUB_LOGS="2026-12-31 ERROR boom"
run_valid
expect_rc "refuses a log with an error line" 1
expect_out "names the log error check" "REFUSED log error lines"
expect_no_out "prints no log text" "boom"

reset_env
reset_args
export STUB_RUN_FAIL_POD=shared-after
run_valid
expect_rc "refuses when the second pod cannot be made" 1
expect_out "names the pod make check" "REFUSED pod make"
expect_call "removes the first pod after the second fails" "kubectl delete pod shared-before"
expect_no_call "removes no pod it did not make" "kubectl delete pod shared-after"
expect_no_call "removes no namespace after a failed pod make" "kubectl delete namespace"
expect_out "reads back the namespace after a failed pod make" "remaining in $NAMESPACE: none"

printf '%s passed, %s failed\n' "$PASSED" "$FAILED"
if [ "$FAILED" -ne 0 ]; then
  exit 1
fi
exit 0
