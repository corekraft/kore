set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
java_tool="java@temurin-25.0.2+10.0.LTS"
kubeconfig="${AGENT_RUNTIME_SUBSTRATE_KUBECONFIG:-$root/substrate-trial/kubeconfig}"
kubectl_ate="${AGENT_RUNTIME_KUBECTL_ATE:-$root/substrate-trial/bin/kubectl-ate}"
atespace="${AGENT_RUNTIME_ATESPACE:-ate-demo-sandbox}"
kubectl="${AGENT_RUNTIME_KUBECTL_BIN:-$(command -v kubectl || true)}"
template="${AGENT_RUNTIME_TEMPLATE:-agent-template}"

usage() {
  cat <<EOF
bash demo/live.sh '<shell command>' ['<shell command after suspend and resume>']

Starts the agent-runtime service on 127.0.0.1, starts one agent sandbox through its API as an
Agent Substrate actor, runs the command in it, lists, gets and stops it, all through the API.
With a second command, the agent sandbox is suspended and resumed between the two commands.
Before it ends, the run stops the agent sandbox that it started.

Settings, as environment variables:
  AGENT_RUNTIME_SUBSTRATE_KUBECONFIG  kubeconfig of the local trial cluster (default substrate-trial/kubeconfig)
  AGENT_RUNTIME_KUBECTL_ATE           the kubectl-ate that the service calls (default substrate-trial/bin)
  AGENT_RUNTIME_KUBECTL_BIN           the kubectl that the service calls (default: the one on PATH)
  AGENT_RUNTIME_ATESPACE              the atespace of the actors (default ate-demo-sandbox)
  AGENT_RUNTIME_TEMPLATE              the actor template, of the agent image (default agent-template)
EOF
}

fail() {
  echo "STOPPED: $1" >&2
  exit 1
}

if [ "$#" -eq 1 ] && { [ "$1" = "-h" ] || [ "$1" = "--help" ]; }; then
  usage
  exit 0
fi
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  usage
  exit 2
fi

[ -f "$kubeconfig" ] && [ -r "$kubeconfig" ] ||
  fail "The kubeconfig file $kubeconfig is missing or not readable. Set AGENT_RUNTIME_SUBSTRATE_KUBECONFIG to the kubeconfig of the trial cluster."
[ -x "$kubectl_ate" ] || fail "No kubectl-ate at $kubectl_ate. The service calls it. Set AGENT_RUNTIME_KUBECTL_ATE."
[ -x "$kubectl" ] || fail "No kubectl. The service calls it. Set AGENT_RUNTIME_KUBECTL_BIN."
grep -qE '^[[:space:]]*server: https://127\.0\.0\.1:' "$kubeconfig" &&
  ! grep -E '^[[:space:]]*server:' "$kubeconfig" | grep -qvE 'https://127\.0\.0\.1:' ||
  fail "$kubeconfig names a server that is not on 127.0.0.1. This script drives a local trial cluster only."

work="$(mktemp -d)"
service_pid=""
base=""
sandbox=""
request_key="live-$(date +%s)-$$"

free_port() {
  python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}

field() {
  python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1])).get(sys.argv[2], ""))' "$work/response" "$1" 2>/dev/null
}

call() {
  local method="$1" path="$2" body="${3:-}" key="${4:-}"
  local args=(--noproxy '*' -s -m 200 -o "$work/response" -w '%{http_code}' -X "$method")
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
  echo "== Stop the agent sandbox through the API"
  call DELETE "/api/v1/agent-sandboxes/$sandbox"
  if [ "$status" = "200" ]; then
    echo "Stopped. NOTHING IS ARCHIVED: the files and the memory of the actor are deleted."
  else
    echo "STOPPED: the API did not stop the agent sandbox $sandbox. Its actor sandbox-$sandbox may still be there." >&2
    return 1
  fi
}

cleanup() {
  local result=$?
  trap - EXIT INT TERM
  set +e
  if [ -n "$base" ]; then
    stop_sandbox || result=1
  fi
  if [ -n "$service_pid" ]; then
    kill "$service_pid" 2>/dev/null
    wait "$service_pid" 2>/dev/null
    echo "The service is stopped."
  fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "NOTHING IS ARCHIVED in this run: the archive is a local stand-in that only confirms."
echo "Stand-ins: the caller (one local caller), Lanes admission (in memory). No Identity, no Secrets, no model key."
echo "The service keeps its record of each agent sandbox in memory only."
echo "The actor has the size of the template $template, not the size of the standard sandbox."
echo "Head: $(git -C "$root" rev-parse HEAD)"
echo
echo "== Build the service"
if ! mise exec "$java_tool" gradle@9.9.1 -- gradle --no-daemon -q -p "$root/apps/agent-runtime" bootJar >"$work/build.log" 2>&1; then
  cat "$work/build.log"
  exit 1
fi
jar="$(find "$root/apps/agent-runtime/build/libs" -name '*.jar' ! -name '*-plain.jar' | head -1)"
java_bin="$(mise exec "$java_tool" -- sh -c 'command -v java')"
port="$(free_port)"

echo "== Start the service on 127.0.0.1:$port"
env -i PATH=/usr/bin:/bin HOME="$work" "$java_bin" -jar "$jar" \
  --server.address=127.0.0.1 \
  --server.port="$port" \
  --agent-runtime.api.enabled=true \
  --agent-runtime.demo=false \
  --agent-runtime.local-caller.enabled=true \
  --agent-runtime.local-archive.enabled=true \
  --agent-runtime.substrate.enabled=true \
  --agent-runtime.substrate.command="$kubectl_ate" \
  --agent-runtime.substrate.kubeconfig="$kubeconfig" \
  --agent-runtime.substrate.kubectl="$kubectl" \
  --agent-runtime.substrate.atespace="$atespace" \
  --agent-runtime.substrate.template="$template" \
  --agent-runtime.quotas.factory=2 \
  --agent-runtime.warm-pool=0 \
  >"$work/service.log" 2>&1 &
service_pid=$!

for _ in $(seq 1 120); do
  curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$port/actuator/health" && break
  if ! kill -0 "$service_pid" 2>/dev/null; then
    tail -30 "$work/service.log"
    fail "The service did not start."
  fi
  sleep 0.5
done
base="http://127.0.0.1:$port"

echo
echo "== Start an agent sandbox through the API"
call POST /api/v1/agent-sandboxes \
  '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"substrate-trial","holder":"local-caller","live":false}' \
  "$request_key"
if [ "$status" != "201" ]; then
  grep -E " (WARN|ERROR) |Exception" "$work/service.log" | cut -c1-500 | head -10 || true
  fail "The API did not start an agent sandbox."
fi
sandbox="$(field id)"

echo
echo "The actor runs no command server and opens no port. The service runs each command with runsc exec"
echo "in the worker pod. So a caller needs the right pods/exec in the cluster of the actors."

run_command() {
  local body
  body="$(python3 -I -c 'import json, sys; print(json.dumps({"command": sys.argv[1]}))' "$1")"
  echo
  echo "\$ $1"
  status="$(curl --noproxy '*' -s -m 200 -o "$work/response" -w '%{http_code}' -X POST \
    -H "Content-Type: application/json" -d "$body" "$base/api/v1/agent-sandboxes/$sandbox/commands")" || status="000"
  echo "> POST /api/v1/agent-sandboxes/$sandbox/commands"
  echo "< HTTP $status"
  if [ "$status" != "200" ]; then
    cat "$work/response"
    echo
    return 1
  fi
  python3 -I -c 'import json, sys
result = json.load(open(sys.argv[1]))
sys.stdout.write(result["stdout"])
sys.stderr.write(result["stderr"])
print("exit code:", result["exitCode"])
sys.exit(result["exitCode"] if 0 <= result["exitCode"] < 256 else 1)' "$work/response"
}

task_result=0
run_command "$1" || task_result=$?

if [ "$#" -eq 2 ]; then
  echo
  echo "== Suspend and resume through the API"
  call POST "/api/v1/agent-sandboxes/$sandbox/suspend"
  [ "$status" = "200" ] || fail "The API did not suspend the agent sandbox."
  call POST "/api/v1/agent-sandboxes/$sandbox/resume"
  [ "$status" = "200" ] || fail "The API did not resume the agent sandbox."
  run_command "$2" || task_result=$?
fi

echo
echo "== List and get through the API"
call GET "/api/v1/agent-sandboxes?suborg=factory"
call GET "/api/v1/agent-sandboxes/$sandbox"

exit "$task_result"
