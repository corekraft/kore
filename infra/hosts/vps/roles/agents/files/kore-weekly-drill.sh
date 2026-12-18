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
  database-start)
    data="$RUNTIME_DIRECTORY/pgdata"
    if [ ! -d "$data" ]; then
      "$KORE_DRILL_PG_BIN/initdb" --pgdata="$data" --username="$(id -un)" --auth-local=peer --auth-host=reject >/dev/null
    fi
    "$KORE_DRILL_PG_BIN/pg_ctl" --pgdata="$data" --log="$RUNTIME_DIRECTORY/postgres.log" --wait --options="-k $RUNTIME_DIRECTORY -c listen_addresses=''" start
    "$KORE_DRILL_PG_BIN/createdb" canary
    ;;
  database-stop)
    data="$RUNTIME_DIRECTORY/pgdata"
    if [ -f "$data/postmaster.pid" ]; then
      "$KORE_DRILL_PG_BIN/pg_ctl" --pgdata="$data" --mode=fast --wait stop
    fi
    ;;
  drill)
    recipient=$(cat "$RUNTIME_DIRECTORY/recipient")
    exec /usr/bin/env node "$RUNTIME_DIRECTORY/dist/src/cluster/backup-main.js" \
      --environment "${KORE_DRILL_ENVIRONMENT:-vps}" \
      --namespace backup-canary \
      --cluster canary-db \
      --database canary \
      --mode weekly-restore-drill \
      --drill-recipient "$recipient"
    ;;
  *)
    echo "kore-weekly-drill: no mode named \"${1:-}\". Run it with recipient, database-start, drill or database-stop." >&2
    exit 2
    ;;
esac
