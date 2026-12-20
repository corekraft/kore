#!/bin/sh

host=kore-agent-runner
mode="${1:-}"
uninstall="${CANARY_K3S_UNINSTALL:-/usr/local/bin/k3s-uninstall.sh}"
snapshot="${CANARY_SNAPSHOT_DIR:-}"

ok() {
  echo "canary: ok $1"
}

fail() {
  echo "canary: FAIL $1 on $host. Cause: $2. Fix: $3."
  rollback
}

check_snapshot() {
  if [ -z "$snapshot" ]; then
    echo "canary: FAIL snapshot on $host. Cause: CANARY_SNAPSHOT_DIR is not set. Fix: set CANARY_SNAPSHOT_DIR to the directory that holds nft.rules and iptables.rules. No uninstall ran."
    exit 1
  fi
  for file in nft.rules iptables.rules; do
    if [ ! -r "$snapshot/$file" ]; then
      echo "canary: FAIL snapshot on $host. Cause: $snapshot/$file is missing or not readable. Fix: copy $file into $snapshot, or set CANARY_SNAPSHOT_DIR to the directory that holds it. No uninstall ran."
      exit 1
    fi
  done
}

rollback() {
  check_snapshot
  failed=""
  "$uninstall" || failed="$failed run $uninstall;"
  nft -f "$snapshot/nft.rules" || failed="$failed nft -f $snapshot/nft.rules;"
  iptables-restore "$snapshot/iptables.rules" || failed="$failed iptables-restore $snapshot/iptables.rules;"
  if [ -z "$failed" ]; then
    echo "canary: rolled back"
  else
    echo "canary: rollback incomplete on $host. Failed steps:$failed Fix: run each failed step by hand, then restore the rules from $snapshot."
  fi
  exit 1
}

check() {
  curl --max-time 10 -sS -o /dev/null https://github.com
  status=$?
  if [ "$status" -ne 0 ]; then
    fail github "curl exited $status for https://github.com" "check that $host can reach https://github.com"
  fi
  ok github
  curl --max-time 10 -sS -o /dev/null https://api.anthropic.com
  status=$?
  if [ "$status" -ne 0 ]; then
    fail anthropic "curl exited $status for https://api.anthropic.com" "check that $host can reach https://api.anthropic.com"
  fi
  ok anthropic
  lanes="$(hc ls)"
  status=$?
  if [ "$status" -ne 0 ]; then
    fail hc "hc ls exited $status" "check the hc connection from $host to the owner's hc"
  fi
  ok hc
  if [ -z "${CANARY_LANE_TERMINAL:-}" ]; then
    fail lane "CANARY_LANE_TERMINAL is not set" "set CANARY_LANE_TERMINAL to one lane terminal name"
  fi
  if ! printf '%s\n' "$lanes" | grep -F -q -- "$CANARY_LANE_TERMINAL"; then
    fail lane "hc ls does not list $CANARY_LANE_TERMINAL" "start the lane terminal $CANARY_LANE_TERMINAL, or set CANARY_LANE_TERMINAL to a name that hc ls lists"
  fi
  ok lane
  echo "canary: pass"
  exit 0
}

case "$mode" in
  check)
    check
    ;;
  *)
    echo "canary: unknown mode \"$mode\". The only mode is check. Run: agent-runner-canary.sh check"
    exit 2
    ;;
esac
