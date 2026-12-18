#!/usr/bin/env bash
set -euo pipefail

PUBLIC_NAME=undercurrent.platform.nonprod.corekraft.ca
GITHUB_META_URL=https://api.github.com/meta
WINDOW_SECONDS=30
MIN_LEAD_SECONDS=180
FLOOD_WORKERS=20

fail() {
  echo "$1" >&2
  exit 1
}

send_worker() {
  local start="$1" end="$2" pause="$3" at code
  while [ "$(date +%s)" -lt "$end" ]; do
    at=$(date +%s)
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "https://$PUBLIC_NAME/" 2>/dev/null) || code=000
    echo "$(( at - start )) $code"
    [ "$pause" -eq 0 ] || sleep "$pause"
  done
}

send() {
  local start="${1:-}" workers=1 pause=1 end log
  case "$start" in
    ''|*[!0-9]*) fail "the start time must be UTC epoch seconds, for example 1800000000, not \"$start\"; pick one, then run the send mode again" ;;
  esac
  (( start % 60 == 0 )) || fail "the start time $start is not on a minute boundary; pick a value that divides evenly by 60, then run the send mode again"
  (( start - $(date +%s) >= MIN_LEAD_SECONDS )) || fail "the start time $start is not at least three minutes ahead; pick a later start time, then run the send mode again"
  if [ "${2:-}" = flood ]; then
    workers="$FLOOD_WORKERS"
    pause=0
  fi
  end=$(( start + WINDOW_SECONDS ))
  while [ "$(date +%s)" -lt "$start" ]; do
    sleep $(( start - $(date +%s) ))
  done
  log=$(mktemp)
  for _ in $(seq "$workers"); do
    send_worker "$start" "$end" "$pause" >> "$log" &
  done
  wait
  awk '$2 != "000" { reached = 1 } END { exit !reached }' "$log" || {
    rm -f "$log"
    fail "no request reached $PUBLIC_NAME in the window, so no per-second record is written; check that this host can reach the public name over HTTPS, then run the send mode again"
  }
  awk -v window="$WINDOW_SECONDS" '
    $2 == "429" { throttled[$1]++ }
    $2 != "000" && $2 != "429" { served[$1]++ }
    END { for (offset = 0; offset < window; offset++) print offset, served[offset] + 0, throttled[offset] + 0 }
  ' "$log"
  rm -f "$log"
}

egress_word() {
  local address
  address=$(getent ahostsv4 "$PUBLIC_NAME" 2>/dev/null | awk 'NR == 1 { print $1 }') || address=""
  [ -n "$address" ] || { echo same; return; }
  curl -s --fail --max-time 10 "$GITHUB_META_URL" 2>/dev/null \
    | python3 -I -c 'import ipaddress, json, sys; a = ipaddress.ip_address(sys.argv[1]); print("same" if any(a in ipaddress.ip_network(n) for n in json.load(sys.stdin)["actions"]) else "differ")' "$address" 2>/dev/null \
    || echo same
}

record() {
  local first="${1:-}" runner egress outcome
  [ -f "$first" ] || fail "no send record at \"$first\"; download the send run's artifact first, then run the record mode again"
  runner=$(cat)
  [ -n "$runner" ] || fail "no runner lines were given, so no outcome is recorded; paste the runner script's output into the runner_lines input, then run the record mode again"
  awk '!/^[0-9]+ [0-9]+ [0-9]+$/ { bad = 1 } END { exit bad }' <<< "$runner" \
    || fail "a runner line is not \"offset served throttled\", so no outcome is recorded; paste the runner script's output into the runner_lines input unchanged"
  egress=$(egress_word)
  echo "$egress"
  if [ "$egress" = same ]; then
    outcome=inconclusive
  else
    outcome=$(awk -v first="$first" '
      FILENAME == first { if ($3 > 0) throttled[$1] = 1; next }
      $2 > 0 && ($1 in throttled) { shared++ }
      END { print (shared >= 3 ? "separated" : "not separated") }
    ' "$first" - <<< "$runner")
  fi
  echo "$outcome"
  [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "$outcome" >> "$GITHUB_STEP_SUMMARY"
}

case "${1:-}" in
  send)
    shift
    send "$@"
    ;;
  record)
    shift
    record "$@"
    ;;
  *)
    fail "the mode must be send or record: send with a start time, for example two-source-probe.sh send 1800000000, or record with the send record file and the runner lines on standard input"
    ;;
esac
