#!/bin/sh
set -eu

case "${1:-}" in
  recipient)
    drill_user="${2:?give the drill account as the second argument}"
    identity="${3:?give the identity path as the third argument}"
    agent_user="${4:?give the agent account as the fourth argument}"
    keygen=$(find "/home/$agent_user/.local/share/mise/installs/age" -name age-keygen | head -n 1)
    if [ -z "$keygen" ]; then
      echo "kore-weekly-drill: no age-keygen under the agent's mise installs. Install the age tool for $agent_user, then start the drill again." >&2
      exit 1
    fi
    runuser -u "$drill_user" -- "$keygen" -y "$identity" > "$RUNTIME_DIRECTORY/recipient"
    ;;
  drill)
    recipient=$(cat "$RUNTIME_DIRECTORY/recipient")
    exec /usr/bin/env node tools/kore/dist/src/cluster/backup-main.js \
      --environment "${KORE_DRILL_ENVIRONMENT:-vps}" \
      --namespace backup-canary \
      --cluster canary-db \
      --database canary \
      --mode weekly-restore-drill \
      --drill-recipient "$recipient"
    ;;
  *)
    echo "kore-weekly-drill: no mode named \"${1:-}\". Run it with recipient or drill." >&2
    exit 2
    ;;
esac
