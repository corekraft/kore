#!/bin/sh
set -eu

case "${1:-}" in
  recipient)
    identity="${2:?give the identity path as the second argument}"
    keygen=$(command -v age-keygen || true)
    if [ -z "$keygen" ]; then
      echo "kore-weekly-drill: no age-keygen on the PATH of the service. Put the age tool on the PATH in kore-weekly-drill.service, then start the drill again." >&2
      exit 1
    fi
    "$keygen" -y "$identity" > "$RUNTIME_DIRECTORY/recipient"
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
