set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$HOME/.local/bin:$PATH"
java_tool="java@temurin-25.0.2+10.0.LTS"
kubeconfig="${AGENT_RUNTIME_SUBSTRATE_KUBECONFIG:-$root/substrate-trial/kubeconfig}"
kubectl_ate="${AGENT_RUNTIME_KUBECTL_ATE:-$root/substrate-trial/bin/kubectl-ate}"
atespace="${AGENT_RUNTIME_ATESPACE:-ate-demo-sandbox}"
template="${AGENT_RUNTIME_TEMPLATE:-sandbox-template}"

usage() {
  cat <<EOF
bash demo/live.sh '<shell command>' ['<shell command after suspend and resume>']

Starts the agent-runtime service on 127.0.0.1, starts one agent sandbox through its API as an
Agent Substrate actor, runs the command in the actor, lists, gets and stops it through the API.
With a second command, the actor is suspended and resumed between the two commands.
Before it ends, the run deletes the actor that it started and confirms that it is gone.

Settings, as environment variables:
  AGENT_RUNTIME_SUBSTRATE_KUBECONFIG  kubeconfig of the local trial cluster (default substrate-trial/kubeconfig)
  AGENT_RUNTIME_KUBECTL_ATE           the kubectl-ate binary (default substrate-trial/bin/kubectl-ate)
  AGENT_RUNTIME_ATESPACE              the atespace of the actors (default ate-demo-sandbox)
  AGENT_RUNTIME_TEMPLATE              the actor template, with the sandbox demo server (default sandbox-template)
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
[ -x "$kubectl_ate" ] || fail "No kubectl-ate at $kubectl_ate. Set AGENT_RUNTIME_KUBECTL_ATE."
grep -qE '^[[:space:]]*server: https://127\.0\.0\.1:' "$kubeconfig" &&
  ! grep -E '^[[:space:]]*server:' "$kubeconfig" | grep -qvE 'https://127\.0\.0\.1:' ||
  fail "$kubeconfig names a server that is not on 127.0.0.1. This script drives a local trial cluster only."

work="$(mktemp -d)"
service_pid=""
proxy_pid=""
base=""
sandbox=""
actor=""
request_key="live-$(date +%s)-$$"

clean() {
  env -i PATH=/usr/bin:/bin HOME="$work" KUBECONFIG="$kubeconfig" "$@"
}

ate() {
  clean "$kubectl_ate" --kubeconfig "$kubeconfig" "$@" 2> >(grep -v '^Warning: no --token-file' >&2)
}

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

actor_is_gone() {
  local answer
  answer="$(clean "$kubectl_ate" --kubeconfig "$kubeconfig" get actor "$actor" -a "$atespace" 2>&1)" && return 1
  grep -q "code = NotFound" <<<"$answer"
}

stop_sandbox() {
  [ -n "$sandbox" ] || return 0
  echo
  echo "== Stop the agent sandbox through the API"
  call DELETE "/api/v1/agent-sandboxes/$sandbox"
  if [ "$status" = "200" ]; then
    echo "Stopped. NOTHING IS ARCHIVED: the files and the memory of the actor are deleted."
  else
    echo "The API did not stop the agent sandbox."
  fi
}

cleanup() {
  local result=$?
  trap - EXIT INT TERM
  set +e
  [ -n "$proxy_pid" ] && kill "$proxy_pid" 2>/dev/null
  if [ -n "$base" ]; then
    stop_sandbox
  fi
  if [ -n "$service_pid" ]; then
    kill "$service_pid" 2>/dev/null
    wait "$service_pid" 2>/dev/null
    echo "The service is stopped."
  fi
  if [ -n "$actor" ]; then
    echo "== Confirm that the actor of this run is gone"
    actor_is_gone || ate delete actor "$actor" -a "$atespace"
    if actor_is_gone; then
      echo "The actor $actor is gone."
    else
      echo "STOPPED: the actor $actor may still be there. Run: $kubectl_ate --kubeconfig $kubeconfig delete actor $actor -a $atespace" >&2
      result=1
    fi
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
actor="sandbox-$(python3 -I -c 'import hashlib, sys, uuid; print(uuid.UUID(bytes=hashlib.md5(sys.argv[1].encode()).digest(), version=3))' "factory/$request_key")"
call POST /api/v1/agent-sandboxes \
  '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"substrate-trial","holder":"local-caller","live":false}' \
  "$request_key"
if [ "$status" != "201" ]; then
  grep -E " (WARN|ERROR) |Exception" "$work/service.log" | cut -c1-500 | head -10 || true
  fail "The API did not start an agent sandbox."
fi
sandbox="$(field id)"
actor="sandbox-$sandbox"

echo
echo "== The actor in Substrate"
ate get actor "$actor" -a "$atespace"

proxy_port="$(free_port)"
env -i PATH=/usr/bin:/bin HOME="$work" KUBECONFIG="$kubeconfig" "$kubectl_ate" --kubeconfig "$kubeconfig" \
  proxy actor "$actor" -a "$atespace" --address 127.0.0.1 "$proxy_port:80" >"$work/proxy.log" 2>&1 &
proxy_pid=$!

echo
echo "== The command route"
echo "The command goes to the HTTP server of the sandbox demo image, through a proxy on 127.0.0.1:$proxy_port."
echo "That server has NO AUTHORIZATION: each process on this host that reaches the port can run commands"
echo "in the actor while this script runs. The agent-runtime API has no route that runs a command."

run_in_actor() {
  echo
  echo "\$ $1"
  python3 -I - "$proxy_port" "$1" <<'PYTHON'
import json
import sys
import time
import urllib.request

port, command = sys.argv[1], sys.argv[2]
body = json.dumps({"command": ["sh", "-c", command]}).encode()
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
for attempt in range(60):
    try:
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}/process", data=body, headers={"Content-Type": "application/json"}
        )
        with opener.open(request, timeout=120) as answer:
            result = json.load(answer)
        break
    except (ConnectionRefusedError, urllib.error.URLError) as error:
        if attempt == 59 or isinstance(error, urllib.error.HTTPError):
            raise SystemExit(f"STOPPED: the actor did not answer: {error}")
        time.sleep(0.5)
sys.stdout.write(result["stdout"])
sys.stderr.write(result["stderr"])
print(f"exit code: {result['exitCode']}")
sys.exit(result["exitCode"] if 0 <= result["exitCode"] < 256 else 1)
PYTHON
}

task_result=0
run_in_actor "$1" || task_result=$?

if [ "$#" -eq 2 ]; then
  echo
  echo "== Suspend and resume the actor with kubectl-ate (NOT through the agent-runtime API)"
  ate suspend actor "$actor" -a "$atespace"
  ate resume actor "$actor" -a "$atespace"
  run_in_actor "$2" || task_result=$?
fi

echo
echo "== List and get through the API"
call GET "/api/v1/agent-sandboxes?suborg=factory"
call GET "/api/v1/agent-sandboxes/$sandbox"

exit "$task_result"
