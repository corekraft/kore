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

mode_fail() {
  echo "canary: FAIL $1 on $host. Cause: $2. Fix: $3. The live rules were not changed."
  exit 1
}

need_snapshot_dir() {
  if [ -z "$snapshot" ]; then
    mode_fail "$1" "CANARY_SNAPSHOT_DIR is not set" "set CANARY_SNAPSHOT_DIR to the directory that holds nft.rules and iptables.rules"
  fi
  if [ ! -d "$snapshot" ]; then
    mode_fail "$1" "$snapshot is not a directory" "create $snapshot, or set CANARY_SNAPSHOT_DIR to a directory that exists"
  fi
}

rules_equal() {
  need_snapshot_dir rules-equal
  for file in nft.rules iptables.rules; do
    if [ ! -r "$snapshot/$file" ]; then
      mode_fail rules-equal "$snapshot/$file is missing or not readable" "run snapshot first, or copy $file into $snapshot"
    fi
  done
  live_nft="$(nft list ruleset)"
  status=$?
  if [ "$status" -ne 0 ]; then
    mode_fail rules-equal "nft list ruleset exited $status" "run nft list ruleset on $host by hand to see the error"
  fi
  live_iptables="$(iptables-save)"
  status=$?
  if [ "$status" -ne 0 ]; then
    mode_fail rules-equal "iptables-save exited $status" "run iptables-save on $host by hand to see the error"
  fi
  saved_nft="$(cat "$snapshot/nft.rules")"
  saved_iptables="$(cat "$snapshot/iptables.rules")"
  if [ "$live_nft" = "$saved_nft" ] && [ "$live_iptables" = "$saved_iptables" ]; then
    echo "canary: rules equal"
    exit 0
  fi
  echo "canary: rules differ"
  exit 1
}

snapshot_rules() {
  need_snapshot_dir snapshot
  if [ -e "$snapshot/nft.rules" ] || [ -e "$snapshot/iptables.rules" ]; then
    echo "canary: snapshot exists; move it first"
    exit 1
  fi
  if [ ! -w "$snapshot" ]; then
    mode_fail snapshot "$snapshot is not writable" "give the user that runs the canary write access to $snapshot, or set CANARY_SNAPSHOT_DIR to a writable directory"
  fi
  live_nft="$(nft list ruleset)"
  status=$?
  if [ "$status" -ne 0 ]; then
    mode_fail snapshot "nft list ruleset exited $status" "run nft list ruleset on $host by hand to see the error"
  fi
  live_iptables="$(iptables-save)"
  status=$?
  if [ "$status" -ne 0 ]; then
    mode_fail snapshot "iptables-save exited $status" "run iptables-save on $host by hand to see the error"
  fi
  if ! printf '%s\n' "$live_nft" > "$snapshot/nft.rules"; then
    mode_fail snapshot "could not write $snapshot/nft.rules" "check that $snapshot is writable"
  fi
  if ! printf '%s\n' "$live_iptables" > "$snapshot/iptables.rules"; then
    mode_fail snapshot "could not write $snapshot/iptables.rules, but $snapshot/nft.rules was written" "check that $snapshot is writable, move nft.rules, then run snapshot again"
  fi
  echo "canary: snapshot written to $snapshot"
  exit 0
}

case "$mode" in
  check)
    check
    ;;
  rules-equal)
    rules_equal
    ;;
  snapshot)
    snapshot_rules
    ;;
  *)
    echo "canary: unknown mode \"$mode\". The modes are check, rules-equal and snapshot. Run: agent-runner-canary.sh check"
    exit 2
    ;;
esac
