#!/bin/sh
set -u

CONTEXT=k3d-kore-local
CLUSTER=kore-local

GRANTS_IMAGE=
PROVIDER_IMAGE=
PROVIDER_BEFORE_IMAGE=

TMP=
NAMESPACE=
RUN_HEAD=
RUN_HEAD_SHORT=
REPO_ROOT=
REPORT_DIR=
RUN_REPORT=
POD_LOG=
POD=
GRANTS_TAG=
PROVIDER_TAG=
PROVIDER_CONTAINER=
PROVIDER_START_CONTAINER=
PROVIDER_BEFORE_START_CONTAINER=
PROVIDER_RUN_START_CONTAINER=
PORT_FORWARD_PIDS=
GRANTS_PF_PID=
TAGS_MADE=
NAMESPACE_MADE=0
TLS_SECRET_MADE=0
DB_SECRET_MADE=0
GRANTS_APPLIED=0

refuse() {
  printf 'REFUSED %s: %s\n' "$1" "$2"
  if [ -n "$TMP" ] && [ -f "$TMP/grants-port-forward.log" ]; then
    printf 'PORT-FORWARD LOG last 5 lines:\n'
    tail -n 5 "$TMP/grants-port-forward.log" 2>/dev/null || true
  fi
  exit 1
}

record() {
  if ! mkdir -p "$REPORT_DIR" 2>/dev/null; then
    printf 'REPORT WRITE FAILED: cannot create %s. Write this line by hand: %s\n' "$REPORT_DIR" "$1"
    return
  fi
  if ! printf '%s\n' "$1" >> "$RUN_REPORT" 2>/dev/null; then
    printf 'REPORT WRITE FAILED: cannot write %s. Write this line by hand: %s\n' "$RUN_REPORT" "$1"
    return
  fi
  printf '%s\n' "$1"
}

delete_object() {
  if ! kubectl --context "$CONTEXT" --namespace "$NAMESPACE" delete "$1" "$2" --ignore-not-found >/dev/null 2>&1; then
    printf 'CLEANUP FAILED %s %s. Run kubectl --context %s --namespace %s delete %s %s by hand.\n' "$1" "$2" "$CONTEXT" "$NAMESPACE" "$1" "$2"
  fi
}

save_pod_logs() {
  if [ -n "$POD" ] && [ "$NAMESPACE_MADE" = 1 ]; then
    if ! mkdir -p "$REPORT_DIR" 2>/dev/null; then
      printf 'SAVE FAILED pod logs: cannot create %s. Run kubectl --context %s --namespace %s logs %s by hand.\n' "$REPORT_DIR" "$CONTEXT" "$NAMESPACE" "$POD"
      return
    fi
    if kubectl --context "$CONTEXT" --namespace "$NAMESPACE" logs "$POD" > "$POD_LOG" 2>&1; then
      record "SAVED pod logs path=$POD_LOG"
    else
      printf 'SAVE FAILED pod logs. Run kubectl --context %s --namespace %s logs %s by hand.\n' "$CONTEXT" "$NAMESPACE" "$POD"
    fi
  fi
}

cleanup() {
  save_pod_logs
  for PID in $PORT_FORWARD_PIDS; do
    kill "$PID" 2>/dev/null || true
  done
  if [ -n "$PROVIDER_START_CONTAINER" ]; then
    docker rm -f "$PROVIDER_START_CONTAINER" >/dev/null 2>&1 || printf 'CLEANUP FAILED provider container %s. Run docker rm -f %s by hand.\n' "$PROVIDER_START_CONTAINER" "$PROVIDER_START_CONTAINER"
  fi
  if [ -n "$PROVIDER_BEFORE_START_CONTAINER" ]; then
    docker rm -f "$PROVIDER_BEFORE_START_CONTAINER" >/dev/null 2>&1 || printf 'CLEANUP FAILED provider before container %s. Run docker rm -f %s by hand.\n' "$PROVIDER_BEFORE_START_CONTAINER" "$PROVIDER_BEFORE_START_CONTAINER"
  fi
  if [ -n "$PROVIDER_RUN_START_CONTAINER" ]; then
    docker rm -f "$PROVIDER_RUN_START_CONTAINER" >/dev/null 2>&1 || printf 'CLEANUP FAILED provider run container %s. Run docker rm -f %s by hand.\n' "$PROVIDER_RUN_START_CONTAINER" "$PROVIDER_RUN_START_CONTAINER"
  fi
  if [ -n "$PROVIDER_CONTAINER" ]; then
    docker rm -f "$PROVIDER_CONTAINER" >/dev/null 2>&1 || printf 'CLEANUP FAILED provider container %s. Run docker rm -f %s by hand.\n' "$PROVIDER_CONTAINER" "$PROVIDER_CONTAINER"
  fi
  if [ "$NAMESPACE_MADE" = 1 ]; then
    if [ "$GRANTS_APPLIED" = 1 ]; then
      delete_object deployment grants
      delete_object service grants
      delete_object serviceaccount grants
    fi
    if [ "$TLS_SECRET_MADE" = 1 ]; then
      delete_object secret grants-tls
    fi
    if [ "$DB_SECRET_MADE" = 1 ]; then
      delete_object secret grants-db-app
    fi
  fi
  for TAG in $TAGS_MADE; do
    if docker rmi "$TAG" >/dev/null 2>&1; then
      printf 'REMOVED tag %s\n' "$TAG"
    else
      printf 'CLEANUP FAILED tag %s. Run docker rmi %s by hand.\n' "$TAG" "$TAG"
    fi
  done
  if [ -n "$TMP" ] && [ -d "$TMP" ]; then
    rm -f "$TMP/ca1.key" "$TMP/ca1.crt" "$TMP/ca1.srl" "$TMP/ca2.key" "$TMP/ca2.crt" "$TMP/server.key" "$TMP/server.csr" "$TMP/server.ext" "$TMP/server.crt" "$TMP/grants.yaml" "$TMP/grants-port-forward.log" "$TMP/liveness.err" "$TMP/readiness.body" "$TMP/readiness.err" "$TMP/plain.err" "$TMP/ProviderProbe.java" "$TMP/openbao-token" "$TMP/projected-token" "$TMP/provider-bundle.pem"
    if ! rmdir "$TMP"; then
      printf 'CLEANUP FAILED temporary folder %s remains. Remove the files you created there by hand, then run rmdir %s.\n' "$TMP" "$TMP"
      exit 1
    fi
  fi
}

while [ $# -gt 0 ]; do
  if [ $# -lt 2 ]; then
    refuse "arguments" "Missing value for $1. Pass $1 <value> after it."
  fi
  case "$1" in
    --grants-image) GRANTS_IMAGE=$2 ;;
    --provider-image) PROVIDER_IMAGE=$2 ;;
    --provider-before-image) PROVIDER_BEFORE_IMAGE=$2 ;;
    *) refuse "arguments" "No flag named $1. Run the script with --grants-image, --provider-image and --provider-before-image." ;;
  esac
  shift 2
done

[ -n "$GRANTS_IMAGE" ] || refuse "arguments" "Missing argument --grants-image. Pass --grants-image with the id of the Grants image built from the run commit."
[ -n "$PROVIDER_IMAGE" ] || refuse "arguments" "Missing argument --provider-image. Pass --provider-image with the id of the credential provider image built from the run commit."
[ -n "$PROVIDER_BEFORE_IMAGE" ] || refuse "arguments" "Missing argument --provider-before-image. Pass --provider-before-image with the id of the credential provider image built from the main commit that the run commit holds."

REPO_ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../../../.." && pwd) || refuse "script path" "The script cannot find the repository root from its own path. Run the script from the repository checkout that holds it."

RUN_HEAD=$(git -C "$REPO_ROOT" rev-parse HEAD) || refuse "run head" "git rev-parse HEAD failed in $REPO_ROOT. Run git status in the checkout, fix it, then run again."
RUN_HEAD_SHORT=$(printf '%s' "$RUN_HEAD" | cut -c1-8)
[ -n "$RUN_HEAD_SHORT" ] || refuse "run head" "git rev-parse HEAD in $REPO_ROOT printed no commit. Check the checkout, then run again."
NAMESPACE="proof-identity-$RUN_HEAD_SHORT"
REPORT_DIR="$REPO_ROOT/.kore/report"
RUN_REPORT="$REPORT_DIR/run-script-report.txt"
POD_LOG="$REPORT_DIR/grants-provider-run-$RUN_HEAD_SHORT-pod.log"

for TOOL in kubectl helm openssl curl docker k3d; do
  command -v "$TOOL" >/dev/null 2>&1 || refuse "tools" "$TOOL is not on PATH. Install $TOOL, then run again."
done

CONTEXTS=$(kubectl --context "$CONTEXT" config get-contexts -o name) || refuse "kubectl context" "kubectl could not list the kubeconfig contexts. Read the kubectl error above, then run again."
printf '%s\n' "$CONTEXTS" | grep -F -x -q -- "$CONTEXT" || refuse "kubectl context" "The kubeconfig has no context named $CONTEXT. Run kubectl config get-contexts to list the contexts, add $CONTEXT, then run again."

if ! docker image inspect "$GRANTS_IMAGE" >/dev/null 2>&1; then
  refuse "grants image" "The image id $GRANTS_IMAGE is not in local Docker. Build the Grants image from the run commit, then pass its id with --grants-image."
fi
if ! docker image inspect "$PROVIDER_IMAGE" >/dev/null 2>&1; then
  refuse "provider image" "The image id $PROVIDER_IMAGE is not in local Docker. Build the credential provider image from the run commit, then pass its id with --provider-image."
fi
if ! docker image inspect "$PROVIDER_BEFORE_IMAGE" >/dev/null 2>&1; then
  refuse "provider before image" "The image id $PROVIDER_BEFORE_IMAGE is not in local Docker. Build the credential provider image from the main commit that the run commit holds, then pass its id with --provider-before-image."
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/grants-provider-run.XXXXXX") || refuse "temporary folder" "mktemp could not create a temporary folder. Check that TMPDIR is writable, then run again."
chmod 700 "$TMP"
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

record "RUN head=$RUN_HEAD namespace=$NAMESPACE grants_image=$GRANTS_IMAGE provider_image=$PROVIDER_IMAGE provider_before_image=$PROVIDER_BEFORE_IMAGE"

NS_ANSWER=$(kubectl --context "$CONTEXT" get namespace "$NAMESPACE" 2>&1 >/dev/null)
NS_RC=$?
if [ "$NS_RC" -eq 0 ]; then
  refuse "namespace" "Namespace $NAMESPACE already exists. Use a run head whose namespace does not exist yet. This script never removes a namespace."
fi
printf '%s\n' "$NS_ANSWER" | grep -q NotFound || refuse "namespace" "kubectl get namespace $NAMESPACE failed with exit $NS_RC and no NotFound answer. Fix the cluster access, then run again."

kubectl --context "$CONTEXT" create namespace "$NAMESPACE" >/dev/null || refuse "namespace" "kubectl create namespace $NAMESPACE failed. Read the kubectl error above, then run again."
NAMESPACE_MADE=1

openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -out "$TMP/ca1.key" >/dev/null 2>&1 || refuse "certificate authority" "openssl could not make the first authority key. Check that openssl is version 3 and supports genpkey, then run again."
openssl req -x509 -new -key "$TMP/ca1.key" -sha256 -days 1 -subj "/CN=grants-provider-run first authority" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$TMP/ca1.crt" >/dev/null 2>&1 || refuse "certificate authority" "openssl could not make the first authority certificate. Check the openssl error above, then run again."
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -out "$TMP/ca2.key" >/dev/null 2>&1 || refuse "certificate authority" "openssl could not make the second authority key. Check that openssl is version 3 and supports genpkey, then run again."
openssl req -x509 -new -key "$TMP/ca2.key" -sha256 -days 1 -subj "/CN=grants-provider-run second authority" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$TMP/ca2.crt" >/dev/null 2>&1 || refuse "certificate authority" "openssl could not make the second authority certificate. Check the openssl error above, then run again."

SERVICE_NAME=grants
SERVER_HOST="$SERVICE_NAME.$NAMESPACE.svc"
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -out "$TMP/server.key" >/dev/null 2>&1 || refuse "server certificate" "openssl could not make the server key. Check that openssl is version 3 and supports genpkey, then run again."
openssl req -new -key "$TMP/server.key" -subj "/CN=$SERVER_HOST" -out "$TMP/server.csr" >/dev/null 2>&1 || refuse "server certificate" "openssl could not make the server certificate request. Check the openssl error above, then run again."
printf 'basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:%s,DNS:%s.cluster.local,IP:127.0.0.1,DNS:localhost\n' "$SERVER_HOST" "$SERVER_HOST" > "$TMP/server.ext"
openssl x509 -req -in "$TMP/server.csr" -CA "$TMP/ca1.crt" -CAkey "$TMP/ca1.key" -CAcreateserial -out "$TMP/server.crt" -days 1 -sha256 -extfile "$TMP/server.ext" >/dev/null 2>&1 || refuse "server certificate" "openssl could not sign the server certificate. Check the openssl error above, then run again."

kubectl --context "$CONTEXT" --namespace "$NAMESPACE" create secret tls grants-tls --cert="$TMP/server.crt" --key="$TMP/server.key" >/dev/null || refuse "grants tls secret" "kubectl could not create secret grants-tls in $NAMESPACE. Read the kubectl error above, then run again."
TLS_SECRET_MADE=1
record "PASS certificates server_name=$SERVER_HOST secret=grants-tls"

kubectl --context "$CONTEXT" --namespace "$NAMESPACE" create secret generic grants-db-app --from-literal=jdbc-uri=jdbc:postgresql://127.0.0.1:1/made-up --from-literal=username=made-up --from-literal=password=made-up >/dev/null || refuse "database secret" "kubectl could not create the made-up secret grants-db-app in $NAMESPACE. Read the kubectl error above, then run again."
DB_SECRET_MADE=1

GRANTS_TAG="kore-local/grants:proof-$RUN_HEAD_SHORT-$$"
PROVIDER_TAG="kore-local/credential-provider:proof-$RUN_HEAD_SHORT-$$"

docker tag "$GRANTS_IMAGE" "$GRANTS_TAG" || refuse "grants image" "docker could not tag $GRANTS_IMAGE as $GRANTS_TAG. Read the docker error above, then run again."
TAGS_MADE="$TAGS_MADE $GRANTS_TAG"
if IMPORTS_OUT=$(k3d image import "$GRANTS_TAG" -c "$CLUSTER" 2>&1); then
  IMPORTS_ONE=$(printf '%s' "$IMPORTS_OUT" | tr '\n' ' ')
  record "IMAGE grants id=$GRANTS_IMAGE tag=$GRANTS_TAG import=ok output=$IMPORTS_ONE"
else
  IMPORTS_ONE=$(printf '%s' "$IMPORTS_OUT" | tr '\n' ' ')
  refuse "grants image load" "k3d image import of $GRANTS_TAG into $CLUSTER failed: $IMPORTS_ONE. Read the k3d error above, fix the cluster access, then run again."
fi

docker tag "$PROVIDER_IMAGE" "$PROVIDER_TAG" || refuse "provider image" "docker could not tag $PROVIDER_IMAGE as $PROVIDER_TAG. Read the docker error above, then run again."
TAGS_MADE="$TAGS_MADE $PROVIDER_TAG"
if IMPORTP_OUT=$(k3d image import "$PROVIDER_TAG" -c "$CLUSTER" 2>&1); then
  IMPORTP_ONE=$(printf '%s' "$IMPORTP_OUT" | tr '\n' ' ')
  record "IMAGE provider id=$PROVIDER_IMAGE tag=$PROVIDER_TAG import=ok output=$IMPORTP_ONE"
else
  IMPORTP_ONE=$(printf '%s' "$IMPORTP_OUT" | tr '\n' ' ')
  refuse "provider image load" "k3d image import of $PROVIDER_TAG into $CLUSTER failed: $IMPORTP_ONE. Read the k3d error above, fix the cluster access, then run again."
fi

if ! helm template grants "$REPO_ROOT/apps/grants/charts/workload" --kube-context "$CONTEXT" --namespace "$NAMESPACE" --show-only templates/grants.yaml --set-string "image.repository=kore-local/grants" --set-string "image.tag=proof-$RUN_HEAD_SHORT-$$" --set-string "image.digest=" --set-string "image.pullPolicy=Never" > "$TMP/grants.yaml"; then
  refuse "helm template" "helm template of the Grants workload chart failed. Read the helm error above, then run again."
fi

GRANTS_APPLIED=1
if ! kubectl --context "$CONTEXT" --namespace "$NAMESPACE" apply -f "$TMP/grants.yaml" >/dev/null; then
  refuse "grants apply" "kubectl apply of Deployment, Service and ServiceAccount grants failed in $NAMESPACE. Read the kubectl error above, then run again."
fi
record "PASS grants apply namespace=$NAMESPACE deployment=grants service=grants serviceaccount=grants"

POD=
i=0
while [ "$i" -lt 180 ]; do
  POD=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" get pods -l app.kubernetes.io/name=grants -o jsonpath='{.items[0].metadata.name}' 2>/dev/null) || POD=
  if [ -n "$POD" ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
[ -n "$POD" ] || refuse "grants pod" "No pod with label app.kubernetes.io/name=grants appeared in $NAMESPACE within 180 seconds. Run kubectl --context $CONTEXT --namespace $NAMESPACE get pods to read why."

PHASE=
i=0
while [ "$i" -lt 180 ]; do
  PHASE=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" get pod "$POD" -o jsonpath='{.status.phase}' 2>/dev/null) || PHASE=
  if [ "$PHASE" = Running ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
[ "$PHASE" = Running ] || refuse "grants pod" "pod/$POD in $NAMESPACE did not reach Running within 180 seconds (phase $PHASE). Run kubectl --context $CONTEXT --namespace $NAMESPACE describe pod $POD to read why."

READY=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" get pod "$POD" -o jsonpath='{range .status.conditions[?(@.type=="Ready")]}{.status}{end}' 2>/dev/null) || READY=
if [ "$READY" = True ]; then
  PF_TARGET="svc/grants"
  PF_PORT=443
else
  PF_TARGET="pod/$POD"
  PF_PORT=8080
fi

free_port() {
  python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()'
}

command -v python3 >/dev/null 2>&1 || refuse "ports" "python3 is not on PATH, and the script uses it to pick free local ports. Install python3, then run again."
GRANTS_LOCAL_PORT=$(free_port) || refuse "ports" "python3 could not pick a free local port. Check python3, then run again."
RESOLVE="$SERVER_HOST:$GRANTS_LOCAL_PORT:127.0.0.1"

port_open() {
  python3 -c 'import socket,sys; s=socket.socket(); s.settimeout(0.5); sys.exit(0 if s.connect_ex(("127.0.0.1", int(sys.argv[1]))) == 0 else 1)' "$1"
}

ensure_port_forward() {
  if [ -n "$GRANTS_PF_PID" ] && kill -0 "$GRANTS_PF_PID" 2>/dev/null; then
    return 0
  fi
  kubectl --context "$CONTEXT" --namespace "$NAMESPACE" port-forward "$PF_TARGET" "$GRANTS_LOCAL_PORT:$PF_PORT" >> "$TMP/grants-port-forward.log" 2>&1 &
  GRANTS_PF_PID=$!
  PORT_FORWARD_PIDS="$PORT_FORWARD_PIDS $GRANTS_PF_PID"
  PF_WAIT_I=0
  while [ "$PF_WAIT_I" -lt 10 ]; do
    if port_open "$GRANTS_LOCAL_PORT"; then
      return 0
    fi
    if ! kill -0 "$GRANTS_PF_PID" 2>/dev/null; then
      break
    fi
    sleep 1
    PF_WAIT_I=$((PF_WAIT_I + 1))
  done
  return 0
}

ensure_port_forward

LIVE_STATUS=000
LIVE_RC=1
i=0
while [ "$i" -lt 180 ]; do
  ensure_port_forward
  LIVE_STATUS=$(curl --silent --show-error --max-time 5 --cacert "$TMP/ca1.crt" --resolve "$RESOLVE" --output /dev/null --write-out '%{http_code}' "https://$SERVER_HOST:$GRANTS_LOCAL_PORT/actuator/health/liveness" 2>"$TMP/liveness.err")
  LIVE_RC=$?
  if [ "$LIVE_RC" -eq 0 ] && [ "$LIVE_STATUS" = 200 ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
if [ "$LIVE_RC" -ne 0 ] || [ "$LIVE_STATUS" != 200 ]; then
  refuse "liveness" "The liveness check to https://$SERVER_HOST:$GRANTS_LOCAL_PORT/actuator/health/liveness got no 200 answer within 180 seconds (last curl exit $LIVE_RC, status $LIVE_STATUS). Read $TMP/liveness.err and run kubectl --context $CONTEXT --namespace $NAMESPACE logs $POD, then run again."
fi

ensure_port_forward
READY_STATUS=$(curl --silent --show-error --max-time 5 --cacert "$TMP/ca1.crt" --resolve "$RESOLVE" --output "$TMP/readiness.body" --write-out '%{http_code}' "https://$SERVER_HOST:$GRANTS_LOCAL_PORT/actuator/health/readiness" 2>"$TMP/readiness.err")
READY_RC=$?
[ "$READY_RC" -eq 0 ] || refuse "readiness" "The readiness call to https://$SERVER_HOST:$GRANTS_LOCAL_PORT/actuator/health/readiness failed with curl exit $READY_RC. Read $TMP/readiness.err and run kubectl --context $CONTEXT --namespace $NAMESPACE logs $POD, then run again."
case "$READY_STATUS" in
  200|503) ;;
  *) refuse "readiness" "The readiness check answered $READY_STATUS, not 200 or 503 because no database exists. Run kubectl --context $CONTEXT --namespace $NAMESPACE logs $POD to read why." ;;
esac
record "PASS start probe liveness=$LIVE_STATUS readiness=$READY_STATUS target=$PF_TARGET"

ensure_port_forward
PLAIN_STATUS=$(curl --silent --max-time 5 --resolve "$RESOLVE" --output /dev/null --write-out '%{http_code}' "http://$SERVER_HOST:$GRANTS_LOCAL_PORT/actuator/health/liveness" 2>"$TMP/plain.err")
PLAIN_RC=$?
if [ "$PLAIN_RC" -eq 0 ]; then
  case "$PLAIN_STATUS" in
    2??|3??) refuse "plain http" "A plain http call to $SERVER_HOST:$GRANTS_LOCAL_PORT answered $PLAIN_STATUS, a normal answer. Check that Grants serves HTTPS only, then run again." ;;
  esac
fi
record "PASS plain http rc=$PLAIN_RC status=$PLAIN_STATUS"

cat > "$TMP/ProviderProbe.java" <<'JAVA'
import dev.kore.credentialprovider.Deadline;
import dev.kore.credentialprovider.GrantsFailure;
import dev.kore.credentialprovider.GrantsSettings;
import dev.kore.credentialprovider.WorkerGrants;
import dev.kore.credentialprovider.WorkerIdentity;
import java.lang.reflect.Method;
import java.time.Clock;

public final class ProviderProbe {
    public static void main(String[] args) {
        if (args.length != 1 || !args[0].equals("grants")) {
            System.out.println("FAULT mode");
            System.exit(2);
        }
        try {
            GrantsSettings settings = GrantsSettings.Companion.from(System.getenv());
            WorkerIdentity identity = workerGrantsOf(settings).findBySandbox("made-up-sandbox", Deadline.Companion.getUnlimited());
            if (identity == null) {
                System.out.println("ANSWER none");
            } else {
                System.out.println("ANSWER identity=" + identity.getWorkerIdentityId());
            }
        } catch (GrantsFailure failure) {
            System.out.println("ANSWER message=" + oneLine(failure.getMessage()));
        } catch (RuntimeException failure) {
            System.out.println("FAULT " + failure.getClass().getName() + " " + oneLine(String.valueOf(failure.getMessage())));
            System.exit(2);
        }
    }

    private static WorkerGrants workerGrantsOf(GrantsSettings settings) {
        try {
            for (Method method : settings.getClass().getMethods()) {
                if (!method.getName().equals("workerGrants")) {
                    continue;
                }
                Class<?>[] parameters = method.getParameterTypes();
                if (parameters.length == 0) {
                    return (WorkerGrants) method.invoke(settings);
                }
                if (parameters.length == 1 && parameters[0].getName().equals("java.time.Clock")) {
                    return (WorkerGrants) method.invoke(settings, Clock.systemUTC());
                }
            }
        } catch (ReflectiveOperationException failure) {
            throw new IllegalStateException("GrantsSettings.workerGrants could not be called: " + failure, failure);
        }
        throw new IllegalStateException("GrantsSettings has no workerGrants method");
    }

    private static String oneLine(String text) {
        return String.valueOf(text).replace('\n', ' ').replace('\r', ' ');
    }
}
JAVA

HOST_UID=$(id -u)
HOST_GID=$(id -g)
PROVIDER_JAVA="java"
PROVIDER_LIBS="/app/libs/*"
RUN_MOUNT="/run/grants-run"

ensure_port_forward
FIRST_OUT=$(docker run --rm --network host --user "$HOST_UID:$HOST_GID" --workdir /tmp --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE=$RUN_MOUNT/ca1.crt" "$PROVIDER_IMAGE" "$PROVIDER_JAVA" --class-path "$PROVIDER_LIBS" "$RUN_MOUNT/ProviderProbe.java" grants 2>&1)
FIRST_RC=$?
[ "$FIRST_RC" -eq 0 ] || refuse "provider trust first authority" "The provider call with the first authority exited $FIRST_RC: $FIRST_OUT. Read the output above and fix the provider image or the Grants call, then run again."
case "$FIRST_OUT" in
  "ANSWER "*) ;;
  *) refuse "provider trust first authority" "The provider call with the first authority printed no HTTP answer line: $FIRST_OUT. Check the provider image and Grants, then run again." ;;
esac
case "$FIRST_OUT" in
  *"TLS connection to Grants was refused"*|*"Grants could not be reached"*|*"FAULT "*)
    refuse "provider trust first authority" "The provider with the first authority did not get an HTTP answer from Grants: $FIRST_OUT. Check that Grants serves the first authority certificate and that the port-forward answers, then run again." ;;
esac
record "PASS provider trusts first authority detail=$FIRST_OUT"

LOGS_BEFORE_TEXT=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" logs "$POD" 2>/dev/null) || refuse "grants logs" "kubectl logs $POD failed in $NAMESPACE. Read the kubectl error above, then run again."
LOGS_BEFORE=$(printf '%s\n' "$LOGS_BEFORE_TEXT" | wc -l | tr -d ' ')

ensure_port_forward
SECOND_OUT=$(docker run --rm --network host --user "$HOST_UID:$HOST_GID" --workdir /tmp --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE=$RUN_MOUNT/ca2.crt" "$PROVIDER_IMAGE" "$PROVIDER_JAVA" --class-path "$PROVIDER_LIBS" "$RUN_MOUNT/ProviderProbe.java" grants 2>&1)
SECOND_RC=$?
[ "$SECOND_RC" -eq 0 ] || refuse "provider trust second authority" "The provider call with the second authority exited $SECOND_RC: $SECOND_OUT. Read the output above and fix the provider image or the Grants call, then run again."
case "$SECOND_OUT" in
  "ANSWER message="*"TLS connection to Grants was refused: SSL"*) ;;
  *) refuse "provider trust second authority" "The provider with only the second authority did not fail with a TLS certificate error: $SECOND_OUT. Check that the provider trusts only the second authority and that Grants serves a certificate of the first authority, then run again." ;;
esac

LOGS_AFTER_TEXT=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" logs "$POD" 2>/dev/null) || refuse "grants logs" "kubectl logs $POD failed in $NAMESPACE. Read the kubectl error above, then run again."
LOGS_AFTER=$(printf '%s\n' "$LOGS_AFTER_TEXT" | wc -l | tr -d ' ')
record "PASS provider refuses second authority Grants log lines_before=$LOGS_BEFORE lines_after=$LOGS_AFTER"

printf 'made-up-openbao-token\n' > "$TMP/openbao-token"
printf 'made-up-projected-token\n' > "$TMP/projected-token"
cat "$TMP/server.crt" "$TMP/server.key" > "$TMP/provider-bundle.pem"
PROVIDER_PORT=$(free_port) || refuse "ports" "python3 could not pick a free port for the provider. Check python3, then run again."
PROVIDER_START_CONTAINER="grants-provider-run-start-$$"

ensure_port_forward
docker run -d --rm --network host --user "$HOST_UID:$HOST_GID" --name "$PROVIDER_START_CONTAINER" --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_ENABLED=true" -e "KORE_CREDENTIAL_PROVIDER_PORT=$PROVIDER_PORT" -e "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE=$RUN_MOUNT/provider-bundle.pem" -e "KORE_CREDENTIAL_PROVIDER_CLIENT_CA=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_ATESPACE=made-up-atespace" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS=https://openbao.made-up.invalid:8200" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE=$RUN_MOUNT/openbao-token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT=https://keycloak.platform.kore.internal/realms/platform/protocol/openid-connect/token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID=spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE=$RUN_MOUNT/projected-token" "$PROVIDER_IMAGE" >/dev/null || refuse "provider start" "docker run of the provider with complete token exchange settings failed to start. Read the docker error above, then run again."

STARTPROBE_RC=1
i=0
while [ "$i" -lt 60 ]; do
  if port_open "$PROVIDER_PORT"; then
    STARTPROBE_RC=0
    break
  fi
  STATE=$(docker inspect --format '{{.State.Running}}' "$PROVIDER_START_CONTAINER" 2>/dev/null) || STATE=false
  if [ "$STATE" != true ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
if [ "$STARTPROBE_RC" -ne 0 ]; then
  START_LOG=$(docker logs "$PROVIDER_START_CONTAINER" 2>&1) || START_LOG=
  refuse "provider start" "The provider with complete token exchange settings did not listen on port $PROVIDER_PORT: $START_LOG. Read the provider log above and fix the settings, then run again."
fi
record "PASS provider start complete settings port=$PROVIDER_PORT"
docker rm -f "$PROVIDER_START_CONTAINER" >/dev/null 2>&1 || refuse "provider start" "docker rm -f $PROVIDER_START_CONTAINER failed. Run docker rm -f $PROVIDER_START_CONTAINER by hand, then run again."
PROVIDER_START_CONTAINER=

ensure_port_forward
if MISSING_OUT=$(docker run --rm --network none --user "$HOST_UID:$HOST_GID" --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_ENABLED=true" -e "KORE_CREDENTIAL_PROVIDER_PORT=$PROVIDER_PORT" -e "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE=$RUN_MOUNT/provider-bundle.pem" -e "KORE_CREDENTIAL_PROVIDER_CLIENT_CA=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_ATESPACE=made-up-atespace" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS=https://openbao.made-up.invalid:8200" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE=$RUN_MOUNT/openbao-token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT=https://keycloak.platform.kore.internal/realms/platform/protocol/openid-connect/token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE=$RUN_MOUNT/projected-token" "$PROVIDER_IMAGE" 2>&1); then
  MISSING_RC=0
else
  MISSING_RC=$?
fi
[ "$MISSING_RC" -ne 0 ] || refuse "token exchange missing setting" "The provider started when KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID was missing. Fix the provider settings check, then run again."
case "$MISSING_OUT" in
  *"KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"*"Set it to"*) ;;
  *) refuse "token exchange missing setting" "The refusal with KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID missing did not name the setting and its fix. Read the output above, fix the provider, then run again." ;;
esac
record "PASS token exchange missing setting refused clearly setting=KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID"

PROVIDER_BEFORE_START_CONTAINER="grants-provider-run-before-start-$$"
BEFORE_PROVIDER_PORT=$(free_port) || refuse "ports" "python3 could not pick a free port for the before-image provider. Check python3, then run again."
ensure_port_forward
docker run -d --rm --network host --user "$HOST_UID:$HOST_GID" --name "$PROVIDER_BEFORE_START_CONTAINER" --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_ENABLED=true" -e "KORE_CREDENTIAL_PROVIDER_PORT=$BEFORE_PROVIDER_PORT" -e "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE=$RUN_MOUNT/provider-bundle.pem" -e "KORE_CREDENTIAL_PROVIDER_CLIENT_CA=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_ATESPACE=made-up-atespace" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS=https://openbao.made-up.invalid:8200" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE=$RUN_MOUNT/openbao-token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" "$PROVIDER_BEFORE_IMAGE" >/dev/null || refuse "provider before start" "docker run of the before-image provider with the settings main knows failed to start. Read the docker error above, then run again."

BEFORESTARTPROBE_RC=1
i=0
while [ "$i" -lt 60 ]; do
  if port_open "$BEFORE_PROVIDER_PORT"; then
    BEFORESTARTPROBE_RC=0
    break
  fi
  STATE=$(docker inspect --format '{{.State.Running}}' "$PROVIDER_BEFORE_START_CONTAINER" 2>/dev/null) || STATE=false
  if [ "$STATE" != true ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
if [ "$BEFORESTARTPROBE_RC" -ne 0 ]; then
  BEFORE_START_LOG=$(docker logs "$PROVIDER_BEFORE_START_CONTAINER" 2>&1) || BEFORE_START_LOG=
  refuse "provider before start" "The before-image provider with the settings main knows did not listen on port $BEFORE_PROVIDER_PORT: $BEFORE_START_LOG. Read the provider log above and fix the settings, then run again."
fi
record "PASS provider before-image start main settings port=$BEFORE_PROVIDER_PORT"
docker rm -f "$PROVIDER_BEFORE_START_CONTAINER" >/dev/null 2>&1 || refuse "provider before start" "docker rm -f $PROVIDER_BEFORE_START_CONTAINER failed. Run docker rm -f $PROVIDER_BEFORE_START_CONTAINER by hand, then run again."
PROVIDER_BEFORE_START_CONTAINER=

PROVIDER_RUN_START_CONTAINER="grants-provider-run-run-start-$$"
RUN_PROVIDER_PORT=$(free_port) || refuse "ports" "python3 could not pick a free port for the run-image provider. Check python3, then run again."
ensure_port_forward
docker run -d --rm --network host --user "$HOST_UID:$HOST_GID" --name "$PROVIDER_RUN_START_CONTAINER" --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_ENABLED=true" -e "KORE_CREDENTIAL_PROVIDER_PORT=$RUN_PROVIDER_PORT" -e "KORE_CREDENTIAL_PROVIDER_TLS_BUNDLE=$RUN_MOUNT/provider-bundle.pem" -e "KORE_CREDENTIAL_PROVIDER_CLIENT_CA=$RUN_MOUNT/ca1.crt" -e "KORE_CREDENTIAL_PROVIDER_ATESPACE=made-up-atespace" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_ADDRESS=https://openbao.made-up.invalid:8200" -e "KORE_CREDENTIAL_PROVIDER_OPENBAO_TOKEN_FILE=$RUN_MOUNT/openbao-token" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" "$PROVIDER_IMAGE" >/dev/null || refuse "provider run start" "docker run of the run-image provider with the settings main knows failed to start. Read the docker error above, then run again."

RUNSTARTPROBE_RC=1
i=0
while [ "$i" -lt 60 ]; do
  if port_open "$RUN_PROVIDER_PORT"; then
    RUNSTARTPROBE_RC=0
    break
  fi
  STATE=$(docker inspect --format '{{.State.Running}}' "$PROVIDER_RUN_START_CONTAINER" 2>/dev/null) || STATE=false
  if [ "$STATE" != true ]; then
    break
  fi
  sleep 1
  i=$((i + 1))
done
if [ "$RUNSTARTPROBE_RC" -ne 0 ]; then
  RUN_START_LOG=$(docker logs "$PROVIDER_RUN_START_CONTAINER" 2>&1) || RUN_START_LOG=
  refuse "provider run start" "The run-image provider with the settings main knows did not listen on port $RUN_PROVIDER_PORT: $RUN_START_LOG. Read the provider log above and fix the settings, then run again."
fi
record "PASS provider run-image start main settings port=$RUN_PROVIDER_PORT"
docker rm -f "$PROVIDER_RUN_START_CONTAINER" >/dev/null 2>&1 || refuse "provider run start" "docker rm -f $PROVIDER_RUN_START_CONTAINER failed. Run docker rm -f $PROVIDER_RUN_START_CONTAINER by hand, then run again."
PROVIDER_RUN_START_CONTAINER=

PAIR_ATTEMPT=1
while :; do
  ensure_port_forward
  BEFORE_OUT=$(docker run --rm --network host --user "$HOST_UID:$HOST_GID" --workdir /tmp --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" "$PROVIDER_BEFORE_IMAGE" "$PROVIDER_JAVA" --class-path "$PROVIDER_LIBS" "$RUN_MOUNT/ProviderProbe.java" grants 2>&1)
  BEFORE_RC=$?
  BEFORE_PF_ALIVE=1
  if ! kill -0 "$GRANTS_PF_PID" 2>/dev/null; then
    BEFORE_PF_ALIVE=0
  fi
  ensure_port_forward
  RUN_MAIN_OUT=$(docker run --rm --network host --user "$HOST_UID:$HOST_GID" --workdir /tmp --volume "$TMP:$RUN_MOUNT:ro" -e "KORE_CREDENTIAL_PROVIDER_GRANTS_URL=https://127.0.0.1:$GRANTS_LOCAL_PORT" "$PROVIDER_IMAGE" "$PROVIDER_JAVA" --class-path "$PROVIDER_LIBS" "$RUN_MOUNT/ProviderProbe.java" grants 2>&1)
  RUN_MAIN_RC=$?
  RUN_PF_ALIVE=1
  if ! kill -0 "$GRANTS_PF_PID" 2>/dev/null; then
    RUN_PF_ALIVE=0
  fi
  if [ "$BEFORE_PF_ALIVE" = 1 ] && [ "$RUN_PF_ALIVE" = 1 ]; then
    break
  fi
  if [ "$PAIR_ATTEMPT" -ge 2 ]; then
    refuse "port-forward" "The port-forward to $PF_TARGET in $NAMESPACE stopped during the before-image and run-image comparison after one repeat. Run kubectl --context $CONTEXT --namespace $NAMESPACE logs $POD to read why."
  fi
  PAIR_ATTEMPT=$((PAIR_ATTEMPT + 1))
done
[ "$BEFORE_RC" -eq 0 ] || refuse "provider before-image answer" "The before-image probe call exited $BEFORE_RC: $BEFORE_OUT. Read the output above and fix the before-image provider or the Grants call, then run again."
case "$BEFORE_OUT" in
  "ANSWER "*) ;;
  *) refuse "provider before-image answer" "The before-image probe call printed no HTTP answer line: $BEFORE_OUT. Check the before-image provider and Grants, then run again." ;;
esac
[ "$RUN_MAIN_RC" -eq 0 ] || refuse "provider before-image answer" "The run-image probe call with the settings main knows exited $RUN_MAIN_RC: $RUN_MAIN_OUT. Read the output above and fix the run provider image or the Grants call, then run again."
case "$RUN_MAIN_OUT" in
  "ANSWER "*) ;;
  *) refuse "provider before-image answer" "The run-image probe call with the settings main knows printed no HTTP answer line: $RUN_MAIN_OUT. Check the run provider image and Grants, then run again." ;;
esac
[ "$BEFORE_OUT" = "$RUN_MAIN_OUT" ] || refuse "provider before-image answer" "The before-image client and the run-image client printed different answer lines: before=$BEFORE_OUT run=$RUN_MAIN_OUT. Check that both images refuse the Grants connection in the same way, then run again."
case "$BEFORE_OUT" in
  *"Grants could not be reached"*) ;;
  *) refuse "provider before-image answer" "The before-image client did not print the expected connection failure line with Grants could not be reached: $BEFORE_OUT. Check the expected wording in the script and the provider image, then run again." ;;
esac
record "PASS provider before-image and run-image answer=$BEFORE_OUT"

RESTARTS=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" get pod "$POD" -o jsonpath='{.status.containerStatuses[0].restartCount}' 2>/dev/null) || refuse "grants pod" "kubectl could not read the restart count of pod $POD in $NAMESPACE. Read the kubectl error above, then run again."
[ "$RESTARTS" = 0 ] || refuse "grants pod" "The Grants pod $POD in $NAMESPACE has restart count $RESTARTS, not 0. Run kubectl --context $CONTEXT --namespace $NAMESPACE describe pod $POD to read why."
GRANTS_LOG=$(kubectl --context "$CONTEXT" --namespace "$NAMESPACE" logs "$POD" 2>/dev/null) || refuse "grants logs" "kubectl logs $POD failed in $NAMESPACE. Read the kubectl error above, then run again."
GRANTS_ERROR_LINES=$(printf '%s\n' "$GRANTS_LOG" | grep -c 'ERROR' || true)
if [ "$GRANTS_ERROR_LINES" -eq 0 ]; then
  record "GRANTS pod_restarts=$RESTARTS error_lines=0 first_error_kind=none"
else
  FIRST_ERROR=$(printf '%s\n' "$GRANTS_LOG" | grep -m 1 'ERROR' || true)
  case "$FIRST_ERROR" in
    *[Dd]atabase*|*SQLException*|*jdbc*|*JDBC*|*PostgreSQL*|*HikariPool*|*"Connection refused"*) ;;
    *) refuse "grants log" "The first ERROR line of Grants is not a database error: $FIRST_ERROR. Run kubectl --context $CONTEXT --namespace $NAMESPACE logs $POD to read the log, then run again." ;;
  esac
  record "GRANTS pod_restarts=$RESTARTS error_lines=$GRANTS_ERROR_LINES first_error_kind=database first_error=$FIRST_ERROR"
fi

record "SKIP token exchange with a real Keycloak token: the credential-provider service client is off in the local Keycloak overlay, so a real token needs a change in Keycloak. Left for the A2 run."
printf 'SKIP token exchange with a real Keycloak token: a real token needs a change in Keycloak. Left for the A2 run.\n'
