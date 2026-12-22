set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
java_tool="java@temurin-25.0.2+10.0.LTS"
kubeconfig="${AGENT_RUNTIME_KUBECONFIG:-/home/agent/.kube/spike.yaml}"
namespace="${AGENT_RUNTIME_NAMESPACE:-agent-runner-spike}"
ready_timeout="${AGENT_RUNTIME_READY_TIMEOUT:-300s}"
read -r -a kubectl_command <<<"${AGENT_RUNTIME_KUBECTL:-k3s kubectl}"
runtime_class="kata-clh-runtime-rs-writer-4gi"
node_label="kore.dev/agent-sandbox=true"
defaults="$root/infra/hosts/vps/roles/agent-runner-spike/defaults/main.yaml"

usage() {
  cat <<EOF
bash demo/live-k3s.sh prepare            apply the RuntimeClass and the default-deny policy in $namespace
bash demo/live-k3s.sh '<shell command>'  start one agent sandbox through the API, run the command in it, stop it

The person who installs does these two by hand, one time, after the access step:
  sudo k3s kubectl -n $namespace create quota two-sandboxes --hard=pods=2
  sudo k3s kubectl label node <node> $node_label

Order (Route B of the live plan): canary check, install, quota, label, canary check, prepare,
the first sandbox, canary check. A failed check: run the removal at once.

Before it ends, a run deletes the pods that it started and confirms that none is left.

Settings, as environment variables:
  AGENT_RUNTIME_KUBECONFIG     the kubeconfig file (default /home/agent/.kube/spike.yaml)
  AGENT_RUNTIME_NAMESPACE      the namespace of the agent sandboxes (default agent-runner-spike)
  AGENT_RUNTIME_READY_TIMEOUT  how long to wait for the sandbox to be ready (default 300s)
EOF
}

fail() {
  echo "STOPPED: $1" >&2
  exit 1
}

kube() {
  KUBECONFIG="$kubeconfig" "${kubectl_command[@]}" --kubeconfig="$kubeconfig" -n "$namespace" "$@"
}

if [ "$#" -ne 1 ] || [ "$1" = "-h" ] || [ "$1" = "--help" ]; then
  usage
  [ "$#" -eq 1 ] && exit 0
  exit 2
fi

[ -f "$kubeconfig" ] && [ -r "$kubeconfig" ] ||
  fail "The kubeconfig file $kubeconfig is missing or not readable. The role agent-runner-spike writes it with -e agent_runner_spike_access=true. Set AGENT_RUNTIME_KUBECONFIG to use another path."
command -v "${kubectl_command[0]}" >/dev/null ||
  fail "${kubectl_command[0]} is not on the PATH. Install k3s with the role agent-runner-spike, -e agent_runner_spike_k3s=true."

labelled_nodes() {
  kube get nodes -l "$node_label" -o name
}

if [ "$1" = "prepare" ]; then
  if kube get runtimeclass "$runtime_class" >/dev/null 2>&1; then
    echo "The RuntimeClass $runtime_class is already there."
  else
    kube create -f "$root/demo/live/runtime-class.yaml"
  fi
  sed "s/namespace: agent-sandboxes/namespace: $namespace/" "$root/demo/live/default-deny.yaml" | kube apply -f -
  if [ -z "$(labelled_nodes)" ]; then
    echo "No node has the label $node_label. The person who installs runs:"
    echo "  sudo k3s kubectl label node <node> $node_label"
  fi
  exit 0
fi

task="$1"
kube get runtimeclass "$runtime_class" >/dev/null 2>&1 ||
  fail "The RuntimeClass $runtime_class is not there, or the cluster does not answer. Run bash demo/live-k3s.sh prepare first."
[ -n "$(labelled_nodes)" ] ||
  fail "No node has the label $node_label. The person who installs runs: sudo k3s kubectl label node <node> $node_label"

digest="$(sed -n 's/^agent_runner_spike_writer_image_digest: //p' "$defaults")"
[ -n "$digest" ] || fail "No agent_runner_spike_writer_image_digest in $defaults."
image="ghcr.io/corekraft/agent-writer@$digest"

work="$(mktemp -d)"
service_log="${AGENT_RUNTIME_WORK_LOG:-$work/service.log}"
service_pid=""
sandbox=""
request_key="live-$(date +%s)-$$"
base=""

field() {
  python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$work/response" "$1" 2>/dev/null
}

call() {
  local method="$1" path="$2" body="${3:-}" key="${4:-}"
  local args=(--noproxy '*' -s -o "$work/response" -w '%{http_code}' -X "$method")
  [ -n "$key" ] && args+=(-H "Idempotency-Key: $key")
  [ -n "$body" ] && args+=(-H "Content-Type: application/json" -d "$body")
  : >"$work/response"
  status="$(curl "${args[@]}" "$base$path")" || status="000"
  echo "> $method $path"
  echo "< HTTP $status"
  python3 -I -m json.tool "$work/response" 2>/dev/null || cat "$work/response"
}

stop_sandbox() {
  [ -n "$sandbox" ] || return 0
  echo
  echo "== Stop the sandbox"
  call DELETE "/api/v1/agent-sandboxes/$sandbox"
  if [ "$status" = "200" ]; then
    echo "Stopped. NOTHING IS ARCHIVED: the files of the sandbox are deleted."
  else
    echo "The API did not stop the sandbox."
  fi
}

delete_own_pods() {
  local selector="kore.dev/request-key=$request_key" left
  echo "== Delete the pods of this run and confirm that none is left"
  kube delete pod -l "$selector" --ignore-not-found --wait=true --timeout=120s || return 1
  left="$(kube get pods -l "$selector" -o name)" || return 1
  [ -z "$left" ] || return 1
  echo "No pod of this run is left."
}

cleanup() {
  local result=$?
  trap - EXIT INT TERM
  set +e
  if [ -n "$base" ]; then
    stop_sandbox
  fi
  if [ -n "$service_pid" ]; then
    kill "$service_pid" 2>/dev/null
    wait "$service_pid" 2>/dev/null
    echo "The service is stopped."
  fi
  if [ -n "$base" ]; then
    delete_own_pods || {
      echo "STOPPED: a pod of this run may still run. Run: ${kubectl_command[*]} -n $namespace delete pod -l kore.dev/request-key=$request_key" >&2
      result=1
    }
  fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "NOTHING IS ARCHIVED in this run: the archive is a local stand-in that only confirms."
echo "Lanes admission is a stand-in in memory. No Identity, no Secrets, no model credential."
echo "Namespace: $namespace  RuntimeClass: $runtime_class"
echo "Image: $image"
echo "Head: $(git -C "$root" rev-parse HEAD)"
echo
echo "== Build the service"
if ! mise exec "$java_tool" gradle@9.9.1 -- gradle --no-daemon -q -p "$root/apps/agent-runtime" bootJar >"$work/build.log" 2>&1; then
  cat "$work/build.log"
  exit 1
fi
jar="$(find "$root/apps/agent-runtime/build/libs" -name '*.jar' ! -name '*-plain.jar' | head -1)"
port="$(python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"

echo "== Start the service on 127.0.0.1:$port"
mise exec "$java_tool" -- java -jar "$jar" \
  --server.address=127.0.0.1 \
  --server.port="$port" \
  --agent-runtime.api.enabled=true \
  --agent-runtime.demo=false \
  --agent-runtime.local-caller.enabled=true \
  --agent-runtime.local-archive.enabled=true \
  --agent-runtime.kubernetes.kubeconfig="$kubeconfig" \
  --agent-runtime.pod.namespace="$namespace" \
  --agent-runtime.pod.runtime-class-name="$runtime_class" \
  --agent-runtime.pod.image="$image" \
  --agent-runtime.pod.command=sleep,infinity \
  --agent-runtime.quotas.factory=2 \
  --agent-runtime.warm-pool=0 \
  >"$service_log" 2>&1 &
service_pid=$!

for _ in $(seq 1 120); do
  curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$port/actuator/health" && break
  if ! kill -0 "$service_pid" 2>/dev/null; then
    tail -30 "$service_log"
    fail "The service did not start."
  fi
  sleep 0.5
done
base="http://127.0.0.1:$port"

echo
echo "== Start a sandbox through the API"
call POST /api/v1/agent-sandboxes \
  '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"live-run","holder":"local-caller","live":false}' \
  "$request_key"
if [ "$status" != "201" ]; then
  grep -E " (WARN|ERROR) |Exception" "$service_log" | cut -c1-400 | head -15 || true
  fail "The API did not start a sandbox."
fi
sandbox="$(field id)"
pod="agent-sandbox-$sandbox"

echo
echo "== Wait until the sandbox is ready"
if ! kube wait --for=condition=Ready "pod/$pod" --timeout="$ready_timeout"; then
  kube describe "pod/$pod" || true
  fail "The sandbox $sandbox is not ready."
fi

echo
echo "== Run the command in the sandbox with kubectl exec (the API has no task route)"
echo "\$ $task"
task_result=0
kube exec "$pod" -c sandbox -- sh -c "$task" || task_result=$?
echo "exit code: $task_result"

echo
echo "== List the sandboxes"
call GET "/api/v1/agent-sandboxes?suborg=factory"

exit "$task_result"
