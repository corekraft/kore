set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
fake_pid=""
failures=0

cleanup() {
  local result=$?
  trap - EXIT
  set +e
  [ -n "$fake_pid" ] && kill "$fake_pid" 2>/dev/null
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT

authority() {
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 \
    -subj "/CN=$1" -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -keyout "$work/$1.key" -out "$work/$1.crt" 2>/dev/null
}

authority fake-ca
authority other-ca
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj "/CN=127.0.0.1" \
  -keyout "$work/server.key" -out "$work/server.csr" 2>/dev/null
printf 'subjectAltName=IP:127.0.0.1\n' >"$work/server.ext"
openssl x509 -req -in "$work/server.csr" -CA "$work/fake-ca.crt" -CAkey "$work/fake-ca.key" -CAcreateserial \
  -days 1 -extfile "$work/server.ext" -out "$work/server.crt" 2>/dev/null

python3 -I -c 'import uuid; print("fake-" + uuid.uuid4().hex, end="")' >"$work/expected"
port="$(python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"

kubeconfig() {
  {
    printf 'apiVersion: v1\nkind: Config\nclusters:\n  - name: spike\n    cluster:\n'
    printf '      server: https://127.0.0.1:%s\n' "$port"
    printf '      certificate-authority-data: %s\n' "$(base64 -w0 "$work/$1.crt")"
    printf 'users:\n  - name: spike\n    user:\n      token: "%s"\n' "$(cat "$work/expected")"
    printf 'contexts:\n  - name: spike\n    context:\n      cluster: spike\n      user: spike\n'
    printf 'current-context: spike\n'
  } >"$work/$2"
  chmod 600 "$work/$2"
}
kubeconfig fake-ca kubeconfig
kubeconfig other-ca kubeconfig-wrong-ca

python3 -I "$root/demo/fake_kubernetes.py" "$port" "$work/server.crt" "$work/server.key" \
  "$work/expected" "$work/posted" "$work/keep-pods" &
fake_pid=$!

export AGENT_RUNTIME_KUBECONFIG="$work/kubeconfig"
export AGENT_RUNTIME_KUBECTL="python3 -I $root/demo/fake_kubectl.py"
export FAKE_KUBECTL_STATE="$work/kubectl-state"
export AGENT_RUNTIME_WORK_LOG="$work/service-log"

live() {
  set +e
  bash "$root/demo/live-k3s.sh" "$@" >"$work/output" 2>&1
  status=$?
  set -e
  sed 's/^/    | /' "$work/output"
}

check() {
  if eval "$2"; then
    echo "  ok: $1"
  else
    echo "  FAILED: $1"
    failures=$((failures + 1))
  fi
}

pods_left() {
  python3 -I "$root/demo/fake_kubectl.py" --kubeconfig="$work/kubeconfig" -n agent-runner-spike \
    get pods -o name | grep -c . || true
}

said() { grep -qF "$1" "$work/output"; }
token_hidden() { ! grep -qF "$(cat "$work/expected")" "$work/output"; }

echo "== no kubeconfig file"
AGENT_RUNTIME_KUBECONFIG="$work/none" live 'echo never'
check "stops with a failure" '[ "$status" -ne 0 ]'
check "names the missing file" 'said "The kubeconfig file $work/none is missing"'

echo "== run before prepare"
live 'echo never'
check "stops with a failure" '[ "$status" -ne 0 ]'
check "says to run prepare" 'said "demo/live-k3s.sh prepare"'

echo "== prepare"
live prepare
check "succeeds" '[ "$status" -eq 0 ]'
check "creates the RuntimeClass" 'grep -q "name: kata-clh-runtime-rs-writer-4gi" "$FAKE_KUBECTL_STATE"'
check "applies the default-deny policy in the namespace" 'grep -q "namespace: agent-runner-spike" "$FAKE_KUBECTL_STATE"'
live prepare
check "can run again" '[ "$status" -eq 0 ]'

echo "== one run"
live 'echo hello-from-the-task; echo second-line'
check "succeeds" '[ "$status" -eq 0 ]'
check "prints the output of the command" 'said "hello-from-the-task" && said "second-line"'
check "says that nothing is archived" 'said "NOTHING IS ARCHIVED"'
check "lists the sandbox" 'said "\"state\": \"HELD\""'
check "stops the sandbox" 'said "\"state\": \"GONE\"" && [ "$(pods_left)" -eq 0 ]'
check "never prints the token" 'token_hidden'
check "sends the image, the keep-alive command and the RuntimeClass" \
  'grep -q "ghcr.io/corekraft/agent-writer@sha256:" "$work/posted" && grep -qF "\"command\": [\"sleep\", \"infinity\"]" "$work/posted" && grep -qF "kata-clh-runtime-rs-writer-4gi" "$work/posted"'

echo "== the command fails"
live 'echo before-the-failure; exit 3'
check "gives the exit code of the command" '[ "$status" -eq 3 ]'
check "still stops the sandbox" '[ "$(pods_left)" -eq 0 ]'

echo "== a step fails after the start"
FAKE_KUBECTL_FAIL=wait live 'echo never'
check "stops with a failure" '[ "$status" -ne 0 ]'
check "still stops the sandbox" 'said "\"state\": \"GONE\"" && [ "$(pods_left)" -eq 0 ]'

echo "== the certificate authority does not match"
AGENT_RUNTIME_KUBECONFIG="$work/kubeconfig-wrong-ca" live 'echo never'
check "stops with a failure" '[ "$status" -ne 0 ]'
check "creates no sandbox" '[ "$(pods_left)" -eq 0 ]'
check "never prints the token" 'token_hidden'

echo "== the API reports a stop but the pod stays"
touch "$work/keep-pods"
live 'echo run'
check "succeeds" '[ "$status" -eq 0 ]'
check "deletes its own pod before it ends" '[ "$(pods_left)" -eq 0 ]'

echo "== the pod cannot be deleted"
FAKE_KUBECTL_FAIL=delete live 'echo run'
check "stops with a failure" '[ "$status" -ne 0 ]'
check "says that the pod may still run" 'said "may still run" && [ "$(pods_left)" -eq 1 ]'
rm "$work/keep-pods"

echo "== the next run"
live 'echo run'
check "succeeds" '[ "$status" -eq 0 ]'
check "its service finishes the stop that the run before could not" '[ "$(pods_left)" -eq 0 ]'

echo "== a pod that the run did not start is there"
curl --noproxy '*' -s -o /dev/null --cacert "$work/fake-ca.crt" -H "Authorization: Bearer $(cat "$work/expected")" \
  -d '{"metadata":{"name":"unrelated","labels":{"kore.dev/request-key":"another-run"}}}' \
  "https://127.0.0.1:$port/api/v1/namespaces/agent-runner-spike/pods"
live 'echo run'
check "succeeds" '[ "$status" -eq 0 ]'
check "leaves that pod" '[ "$(pods_left)" -eq 1 ]'

echo "== help"
live --help
check "names the label and the quota that a person adds" \
  'said "label node <node> kore.dev/agent-sandbox=true" && said "create quota two-sandboxes --hard=pods=2"'

echo
if [ "$failures" -ne 0 ]; then
  echo "$failures checks failed."
  exit 1
fi
echo "All checks passed against a fake Kubernetes API and a fake kubectl. No cluster was used."
