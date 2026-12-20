#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "$1" >&2
  exit 1
}

if [ -z "${DATABASE_URL:-}" ]; then
  fail "DATABASE_URL is not set; the N-1 check gives this script the scratch database's URL in it"
fi

rest=${DATABASE_URL#postgres://}
if [ "$rest" = "$DATABASE_URL" ]; then
  rest=${DATABASE_URL#postgresql://}
fi
if [ "$rest" = "$DATABASE_URL" ]; then
  fail "DATABASE_URL must start with postgres:// or postgresql://"
fi

userinfo=${rest%%@*}
if [ "$userinfo" = "$rest" ]; then
  fail "DATABASE_URL has no @ before the host; write it as postgres://user:password@host:port/database"
fi
hostpath=${rest#*@}
hostport=${hostpath%%/*}
dbquery=${hostpath#*/}
database=${dbquery%%\?*}
query=""
if [ "$dbquery" != "$database" ]; then
  query=${dbquery#*\?}
fi

host=${hostport%%:*}
port=5432
if [ "$hostport" != "$host" ]; then
  port=${hostport#*:}
fi

sslmode=""
old_ifs=$IFS
IFS='&'
for pair in $query; do
  case "$pair" in
    sslmode=*) sslmode=${pair#sslmode=} ;;
  esac
done
IFS=$old_ifs
if [ -z "$sslmode" ]; then
  fail "DATABASE_URL has no sslmode parameter; add ?sslmode=disable when the database is a throwaway one"
fi

decode() {
  local decoded
  printf -v decoded '%b' "${1//%/\\x}"
  printf '%s' "$decoded"
}

PGHOST=$host
PGPORT=$port
PGSSLMODE=$sslmode
PGDATABASE=$(decode "$database")
PGUSER=$(decode "${userinfo%%:*}")
PGPASSWORD=$(decode "${userinfo#*:}")
export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSSLMODE

cd "$(dirname "$0")/../bff"
./gradlew --no-daemon migrate
