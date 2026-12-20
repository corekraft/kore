#!/bin/sh

mode="${1:-}"
uninstall="${CANARY_K3S_UNINSTALL:-/usr/local/bin/k3s-uninstall.sh}"

rollback() {
  status=0
  "$uninstall" || status=1
  nft -f "${CANARY_SNAPSHOT_DIR:-}/nft.rules" || status=1
  iptables-restore "${CANARY_SNAPSHOT_DIR:-}/iptables.rules" || status=1
  if [ "$status" -eq 0 ]; then
    echo "canary: rolled back"
  else
    echo "canary: rollback incomplete. Restore the saved rules in ${CANARY_SNAPSHOT_DIR:-} by hand." >&2
  fi
  exit 1
}

verdict() {
  if [ "$2" -eq 0 ]; then
    echo "canary: ok $1"
  else
    echo "canary: FAIL $1"
    rollback
  fi
}

check() {
  curl --max-time 10 -sS -o /dev/null https://github.com
  verdict github $?
  curl --max-time 10 -sS -o /dev/null https://api.anthropic.com
  verdict anthropic $?
  lanes="$(hc ls)"
  verdict hc $?
  [ -n "${CANARY_LANE_TERMINAL:-}" ] && printf '%s\n' "$lanes" | grep -F -q -- "$CANARY_LANE_TERMINAL"
  verdict lane $?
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
