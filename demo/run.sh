set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
java_tool="java@temurin-25.0.2+10.0.LTS"
work="$(mktemp -d)"
service_pid=""
fake_pid=""

cleanup() {
  local result=$?
  trap - EXIT
  set +e
  for pid in $service_pid $fake_pid; do
    kill "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
  done
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT

free_port() {
  python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}

echo "THIS DEMO RUNS AGAINST FAKES, NOT AGAINST A CLUSTER."
echo "Fakes: Kubernetes API, caller check, transcript archive, Identity, and a clock the demo can move."
echo "Lanes admission is the stand-in LocalAdmission of the service. No route reads Secrets."
echo "Head: $(git -C "$root" rev-parse HEAD)"
echo "Run at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo

echo "Building the service..."
if ! mise exec "$java_tool" gradle@9.9.1 -- gradle --no-daemon -q -p "$root/apps/agent-runtime" bootJar >"$work/build.log" 2>&1; then
  cat "$work/build.log"
  exit 1
fi
jar="$(find "$root/apps/agent-runtime/build/libs" -name '*.jar' ! -name '*-plain.jar' | head -1)"

fake_port="$(free_port)"
port="$(free_port)"
python3 -I "$root/demo/fake_kubernetes.py" "$fake_port" &
fake_pid=$!
printf 'no-credential' >"$work/kubernetes-file"

mise exec "$java_tool" -- java -jar "$jar" \
  --server.address=127.0.0.1 \
  --server.port="$port" \
  --agent-runtime.api.enabled=true \
  --agent-runtime.demo=true \
  --agent-runtime.expiry.sweep-seconds=1 \
  --agent-runtime.kubernetes.base-url="http://127.0.0.1:$fake_port" \
  --agent-runtime.kubernetes.token-file="$work/kubernetes-file" \
  --agent-runtime.pod.image=registry.invalid/agent-sandbox:demo \
  >"$work/service.log" 2>&1 &
service_pid=$!

base="http://127.0.0.1:$port"
pods="http://127.0.0.1:$fake_port/api/v1/namespaces/agent-sandboxes/pods"
for _ in $(seq 1 120); do
  curl -s -o /dev/null "$base/demo/journal" && break
  if ! kill -0 "$service_pid" 2>/dev/null; then
    tail -40 "$work/service.log"
    exit 1
  fi
  sleep 0.5
done
echo "The service listens on 127.0.0.1 only."

caller=(-H "X-Demo-Caller: demo-session" -H "X-Demo-Suborg: factory")

step() {
  echo
  echo "=================================================================="
  echo "$1"
  echo "=================================================================="
}

call() {
  local method="$1" path="$2" body="${3:-}" key="${4:-}"
  local args=(-s -o "$work/response" -w '%{http_code}' -X "$method" "${caller[@]}")
  echo
  echo "> $method $path"
  if [ -n "$key" ]; then
    args+=(-H "Idempotency-Key: $key")
    echo "> Idempotency-Key: $key"
  fi
  if [ -n "$body" ]; then
    args+=(-H "Content-Type: application/json" -d "$body")
    echo "> $body"
  fi
  status="$(curl "${args[@]}" "$base$path")"
  echo "< HTTP $status"
  python3 -I -m json.tool "$work/response" 2>/dev/null || cat "$work/response"
}

field() {
  python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$work/response" "$1"
}

pod_names() {
  curl -s "$pods" | python3 -I -c 'import json, sys
items = json.load(sys.stdin)["items"]
print(f"pods in the fake cluster: {len(items)}")
for pod in items:
    meta = pod["metadata"]
    notes = meta["annotations"]
    print("  " + meta["name"] + "  state=" + notes["kore.dev/state"] + "  holder=" + notes.get("kore.dev/holder", "-"))'
}

start_body() {
  printf '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"demo","holder":"demo-session","live":false%s}' "$1"
}

step "1. Start with no size: the default is 4 vCPU and 4 GiB"
pod_names
call POST /api/v1/agent-sandboxes "$(start_body '')" demo-start-1
first="$(field id)"
echo
pod_names

step "2. Start with a shape over the limit: refused, and nothing is created"
pod_names
call POST /api/v1/agent-sandboxes "$(start_body ',"shape":{"vcpu":16,"memoryGiB":4,"egress":[],"secrets":[],"timeLimitHours":24}')" demo-start-refused
echo
pod_names

step "3. Get one agent sandbox"
call GET "/api/v1/agent-sandboxes/$first"

step "4. Start one with PostgreSQL, and print the containers of its pod manifest"
call POST /api/v1/agent-sandboxes "$(start_body ',"services":["postgresql"]')" demo-start-postgresql
second="$(field id)"
echo
echo "Containers of pod agent-sandbox-$second in the fake cluster:"
curl -s "$pods/agent-sandbox-$second" | python3 -I -c 'import json, sys
spec = json.load(sys.stdin)["spec"]
print(json.dumps({key: spec.get(key) for key in ("initContainers", "containers", "volumes")}, indent=2))'

step "5. List the agent sandboxes of the suborg"
call GET "/api/v1/agent-sandboxes?suborg=factory"

step "6. Stop one: archive, then revoke, then delete the pod"
call DELETE "/api/v1/agent-sandboxes/$first"
echo
pod_names
echo "The warm pool refilled after the stop."

step "7. A run whose agent container ends: the sweep ends its agent sandbox"
curl -s -o /dev/null -X POST "$pods/agent-sandbox-$second/end"
echo "The fake cluster now reports the agent container of agent-sandbox-$second as ended with exit code 0."
sleep 3
call GET "/api/v1/agent-sandboxes/$second"

step "8. An expired agent sandbox ends: the demo clock moves 3 hours, past the 2 hour idle limit"
call POST /api/v1/agent-sandboxes "$(start_body '')" demo-start-expiry
third="$(field id)"
echo
echo "> POST /demo/clock?hours=3  (demo only route)"
curl -s -X POST "$base/demo/clock?hours=3"
echo
sleep 3
call GET "/api/v1/agent-sandboxes/$third"
echo
pod_names

step "Calls that the service made to the fakes of the archive and Identity"
curl -s "$base/demo/journal" | python3 -I -c 'import json, sys
for line in json.load(sys.stdin):
    print("  " + line)'

step "Warnings and errors of the service log"
grep -E " (WARN|ERROR) " "$work/service.log" | cut -c1-300 | head -20 || echo "  none"
echo
echo "End of the demo. The service and the fake cluster stop now."
