set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
trial="$root/substrate-trial"
attach_client="$root/demo/substrate/terminal/attach.py"

usage() {
  cat <<EOF
bash demo/live.sh '<shell command>' ['<shell command after suspend and resume>']
bash demo/live.sh --attach

Calls the agent-runtime service in the local trial cluster through a port-forward on 127.0.0.1.
It starts one agent sandbox through the API and runs the command in it, or opens its terminal
with --attach (detach with ctrl+\\). Before it ends, the run stops the agent sandbox.
The service runs in the cluster after bash demo/substrate/deploy.sh.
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

. "$trial/env.sh"

work="$(mktemp -d)"
forward_pid=""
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
  [ -z "$forward_pid" ] || kill "$forward_pid" 2>/dev/null
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "NOTHING IS ARCHIVED in this run: the archive is a local stand-in that only confirms."
echo "Stand-ins: the caller (one local caller), Lanes admission (in memory). No Identity, no Secrets, no model key."
echo "Head: $(git -C "$root" rev-parse HEAD)"

clean kubectl -n agent-runtime port-forward deployment/agent-runtime --address 127.0.0.1 :8080 >"$work/forward.log" 2>&1 &
forward_pid=$!
port=""
for _ in $(seq 1 60); do
  port="$(sed -n 's/^Forwarding from 127\.0\.0\.1:\([0-9]*\) .*/\1/p' "$work/forward.log" | head -1)"
  [ -n "$port" ] && curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$port/actuator/health" && break
  sleep 0.5
done
if [ -z "$port" ] || ! curl --noproxy '*' -s -o /dev/null "http://127.0.0.1:$port/actuator/health"; then
  cat "$work/forward.log"
  fail "No port-forward to the service. Run bash demo/substrate/deploy.sh."
fi
base="http://127.0.0.1:$port"

echo
echo "== Start an agent sandbox through the API"
call POST /api/v1/agent-sandboxes \
  '{"suborg":"factory","lane":"agent-runtime","product":"agent-runtime","idea":"substrate-trial","holder":"local-caller","live":false}' \
  "$request_key"
if [ "$status" != "201" ]; then
  fail "The API did not start an agent sandbox. Run kubectl -n agent-runtime logs deployment/agent-runtime."
fi
sandbox="$(field id)"

if [ "$1" = "--attach" ]; then
  python3 -B "$attach_client" "$base/api/v1/agent-sandboxes/$sandbox/terminal?name=main"
  exit 0
fi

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
